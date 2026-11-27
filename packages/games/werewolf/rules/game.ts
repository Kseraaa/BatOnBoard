import { z } from 'zod';
import type { GameDefinition, PlayerId, Rng } from '@batonboard/engine';
import {
  DEFAULT_DAY_MS,
  DEFENSE_MS,
  DEFAULT_NIGHT_MS,
  HUNTER_MS,
  MAX_DAY_MS,
  MAX_MATCH_ROUNDS,
  MAX_NIGHT_MS,
  MAX_PLAYERS,
  MIN_DAY_MS,
  MIN_MATCH_ROUNDS,
  MIN_NIGHT_MS,
  MIN_PLAYERS,
  TRIAL_MS,
  VOTE_MS,
  WerewolfError,
  WITCH_MS,
} from './constants';
import { createWerewolfBot } from './bot';
import { isMatchOver } from './match';
import {
  countRoles,
  dealtDeck,
  isWolfRole,
  looksLikeWolf,
  looksSpecial,
  presetDeck,
  ROLE_IDS,
  ROLES,
  teamOf,
} from './roles';
import type { NightAction, RoleCounts, RoleId, Team } from './roles';
import type {
  DeathCause,
  Inspection,
  Prompt,
  PublicCause,
  VoteRound,
  WerewolfAction,
  WerewolfOptions,
  WerewolfState,
  WerewolfView,
  WinReason,
  YouView,
} from './types';

const idSchema = z.string().min(1).max(64);

const actionSchema: z.ZodType<WerewolfAction> = z.discriminatedUnion('type', [
  z.object({ type: z.literal('NIGHT'), target: idSchema.nullable() }),
  z.object({ type: z.literal('CUPID'), a: idSchema, b: idSchema }),
  z.object({ type: z.literal('WITCH'), save: z.boolean(), poison: idSchema.nullable() }),
  z.object({ type: z.literal('SHOOT'), target: idSchema.nullable() }),
  z.object({ type: z.literal('START_VOTE') }),
  z.object({ type: z.literal('VOTE'), target: idSchema.nullable() }),
  z.object({ type: z.literal('TRIAL'), kill: z.boolean() }),
  z.object({ type: z.literal('NEXT_ROUND') }),
]);

const deckSchema: z.ZodType<RoleCounts> = z
  .object(
    Object.fromEntries(
      ROLE_IDS.map((id) => [id, z.number().int().min(0).max(ROLES[id].max).optional()]),
    ) as Record<RoleId, z.ZodOptional<z.ZodNumber>>,
  )
  .refine((deck) => (deck.werewolf ?? 0) >= 1, { message: 'needs a werewolf' });

const optionsSchema: z.ZodType<WerewolfOptions> = z.object({
  deck: deckSchema.optional(),
  dayMs: z.number().int().min(MIN_DAY_MS).max(MAX_DAY_MS),
  nightMs: z.number().int().min(MIN_NIGHT_MS).max(MAX_NIGHT_MS),
  rounds: z.number().int().min(MIN_MATCH_ROUNDS).max(MAX_MATCH_ROUNDS).optional(),
  moderator: idSchema.optional(),
});

// ---------- ตัวช่วย ----------

const isAlive = (s: WerewolfState, p: PlayerId) => s.alive.includes(p);
const aliveWith = (s: WerewolfState, role: RoleId) => s.alive.filter((p) => s.roles[p] === role);
const isWolf = (s: WerewolfState, p: PlayerId) => isWolfRole(s.roles[p] ?? 'villager');

/** คืนแรก กามเทพผูกคู่รักแทนการกดตามปกติ */
const cupidTurn = (s: WerewolfState, p: PlayerId) =>
  s.day === 1 && s.roles[p] === 'cupid' && s.lovers === null;

/**
 * สิ่งที่ p ทำได้คืนนี้ — นายพราน/นักบวชที่ใช้พลังไปแล้ว และหมาป่าคืนที่ป่วย กดเหมือนชาวบ้าน
 * ศิษย์ผู้หยั่งรู้ส่องแทนเมื่อผู้หยั่งรู้ตายแล้ว
 */
function nightActionOf(s: WerewolfState, p: PlayerId): NightAction {
  const role = s.roles[p] ?? 'villager';
  const action = ROLES[role].night;
  if (role === 'apprentice') {
    const seers = s.players.filter((q) => s.roles[q] === 'seer');
    return seers.length > 0 && seers.every((q) => !isAlive(s, q)) ? 'inspect' : 'dream';
  }
  if (action === 'snipe' && s.huntressUsed) return 'dream';
  if (action === 'bless' && s.priestUsed) return 'dream';
  if (action === 'kill' && s.wolvesSick) return 'dream';
  return action;
}

/** น้ำหนักเสียงโหวต — นายกเทศมนตรีนับ 2 */
const weight = (s: WerewolfState, p: PlayerId) => (s.roles[p] === 'mayor' ? 2 : 1);
const weightOf = (s: WerewolfState, ps: readonly PlayerId[]) =>
  ps.reduce((sum, p) => sum + weight(s, p), 0);

/** ผลการส่องของ by ที่ส่อง target ด้วยพลัง action (null = ไม่ใช่พลังส่อง) */
function inspect(
  s: WerewolfState,
  by: PlayerId,
  target: PlayerId,
  action: NightAction,
): Inspection | null {
  const role = s.roles[target] ?? 'villager';
  const base = { by, day: s.day, target, role: null };
  switch (action) {
    case 'inspect':
      return { ...base, kind: 'wolf', yes: looksLikeWolf(role) };
    case 'aura':
      return { ...base, kind: 'special', yes: looksSpecial(role) };
    case 'mystic':
      return { ...base, kind: 'role', yes: true, role };
    case 'sorcery':
      return { ...base, kind: 'seer', yes: role === 'seer' };
    default:
      return null;
  }
}

/** เป้าที่เลือกได้ตอนกลางคืน */
function nightTargets(s: WerewolfState, by: PlayerId): PlayerId[] {
  switch (nightActionOf(s, by)) {
    case 'kill':
      return s.alive.filter((p) => !isWolf(s, p));
    case 'protect':
      return s.alive.filter((p) => p !== s.lastProtected);
    default:
      return s.alive.filter((p) => p !== by);
  }
}

/** คนที่โหวตเสนอชื่อได้วันนี้: คนเป็นที่ไม่ถูกแม่หมอไล่ออก (คนถูกสาปใบ้ห้ามพูดแต่ยังโหวตได้) */
const nominators = (s: WerewolfState) => s.alive.filter((p) => p !== s.banished);
/** คนที่ถูกเสนอชื่อได้ — คนถูกไล่ออกไม่อยู่ในหมู่บ้านวันนี้ */
const candidatesOf = (s: WerewolfState) => s.alive.filter((p) => p !== s.banished);
/** คนที่โหวตยืนยันได้: คนเป็นที่ไม่ใช่คนบนแท่น */
const jurors = (s: WerewolfState) => nominators(s).filter((p) => p !== (s.trial?.target ?? null));

interface Match {
  scores: Record<PlayerId, number>;
  round: number;
}

function newGame(
  players: PlayerId[],
  base: Pick<WerewolfState, 'dayMs' | 'nightMs' | 'customDeck' | 'rounds' | 'moderator'>,
  match: Match,
  rng: Rng,
  now: number,
): WerewolfState {
  const hand = dealtDeck(base.customDeck ?? presetDeck(players.length), players.length, (n) =>
    rng.int(n),
  );
  const shuffled = rng.shuffle(hand);
  return {
    ...base,
    // เริ่มด้วยกลางวัน ให้ทุกคนได้คุยกันก่อนคืนแรก
    phase: 'day',
    players,
    roles: Object.fromEntries(players.map((p, i) => [p, shuffled[i] ?? 'villager'])),
    alive: players,
    deaths: {},
    deck: countRoles(hand),
    day: 1,
    deadline: now + base.dayMs,
    acts: {},
    victim: null,
    lovers: null,
    potions: { heal: true, poison: true },
    lastProtected: null,
    inspections: [],
    princeRevealed: false,
    hunters: [],
    afterHunter: 'day',
    voting: null,
    voteRounds: [],
    trial: null,
    lastTrial: null,
    silenced: null,
    banished: null,
    blessed: null,
    priestUsed: false,
    wounded: null,
    wolvesSick: false,
    cubRage: false,
    extraVictim: null,
    huntressUsed: false,
    events: [],
    result: null,
    scores: Object.fromEntries(players.map((p) => [p, match.scores[p] ?? 0])),
    round: match.round,
  };
}

// ---------- ความตายและการจบเกม ----------

/** ฆ่าตามรายการ — คู่รักตายตาม และนายพรานเข้าคิวยิง */
function kill(s: WerewolfState, victims: { id: PlayerId; cause: DeathCause }[]): WerewolfState {
  let alive = s.alive;
  const deaths = { ...s.deaths };
  const hunters = [...s.hunters];
  const events = [...s.events];
  let cubRage = s.cubRage;
  const queue = [...victims];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { id, cause } = next;
    if (!alive.includes(id)) continue;
    alive = alive.filter((p) => p !== id);
    deaths[id] = { day: s.day, cause };
    if (s.roles[id] === 'hunter' && cause !== 'left') hunters.push(id);
    // ลูกหมาป่าตาย = คืนถัดไปฝูงกัดได้ 2 คน
    if (s.roles[id] === 'wolfcub' && cause !== 'left') cubRage = true;
    const partner = s.lovers?.includes(id) ? s.lovers.find((p) => p !== id) : undefined;
    if (partner && alive.includes(partner) && cause !== 'left') {
      queue.push({ id: partner, cause: 'heartbreak' });
      events.push({ type: 'heartbreak', day: s.day, target: partner });
    }
  }
  return { ...s, alive, deaths, hunters, events, cubRage };
}

function winnerOf(s: WerewolfState): { team: Team; reason: WinReason } | null {
  const wolves = s.alive.filter((p) => isWolf(s, p)).length;
  if (wolves === 0) return { team: 'village', reason: 'wolves-dead' };
  if (wolves >= s.alive.length - wolves) return { team: 'wolves', reason: 'wolves-parity' };
  return null;
}

function endGame(
  s: WerewolfState,
  team: Team | null,
  reason: WinReason,
  winners: PlayerId[] = team
    ? s.players.filter((p) => teamOf(s.roles[p] ?? 'villager') === team)
    : [],
): WerewolfState {
  const points = 1;
  const scores = { ...s.scores };
  for (const p of winners) scores[p] = (scores[p] ?? 0) + points;
  return {
    ...s,
    phase: 'over',
    deadline: null,
    voting: null,
    trial: null,
    hunters: [],
    result: { winner: team, winners, points, reason },
    scores,
  };
}

/** วันที่ n ตามด้วยคืนที่ n — เลขวันเพิ่มตอนเช้า (ใน dawn) */
function goTo(s: WerewolfState, next: 'day' | 'night', now: number): WerewolfState {
  if (next === 'day') {
    return {
      ...s,
      phase: 'day',
      deadline: now + s.dayMs,
      voting: null,
      voteRounds: [],
      trial: null,
      lastTrial: null,
    };
  }
  return {
    ...s,
    phase: 'night',
    deadline: now + s.nightMs,
    acts: {},
    victim: null,
    voting: null,
    trial: null,
    silenced: null,
    banished: null,
  };
}

/** หลังมีคนตาย: นายพรานยิงก่อน แล้วค่อยตัดสินว่าจบเกมไหม */
function afterDeaths(s: WerewolfState, next: 'day' | 'night', now: number): WerewolfState {
  if (s.hunters.length > 0) {
    return { ...s, phase: 'hunter', afterHunter: next, deadline: now + HUNTER_MS };
  }
  const win = winnerOf(s);
  if (win) return endGame(s, win.team, win.reason);
  return goTo(s, next, now);
}

// ---------- กลางคืน ----------

/**
 * เหยื่อของหมาป่า: คนที่ได้เสียงฝูงมากสุด เสมอ = คนที่อยู่ก่อนในลำดับผู้เล่น
 * (ไม่สุ่ม เพราะ onDeadline ไม่มี rng) · ลูกหมาป่าตาย = 2 คนที่ได้เสียงมากสุด · ป่วย = ไม่มี
 */
function wolfVictims(s: WerewolfState): PlayerId[] {
  if (s.wolvesSick) return [];
  const counts = new Map<PlayerId, number>();
  for (const w of s.alive.filter((p) => isWolf(s, p))) {
    const t = s.acts[w];
    if (t && isAlive(s, t) && !isWolf(s, t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return s.players
    .filter((p) => counts.has(p))
    .sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0))
    .slice(0, s.cubRage ? 2 : 1);
}

function resolveNight(s: WerewolfState, now: number): WerewolfState {
  const [victim = null, extraVictim = null] = wolfVictims(s);
  const witch = aliveWith(s, 'witch')[0];
  if (witch && (s.potions.heal || s.potions.poison)) {
    return { ...s, phase: 'witch', victim, extraVictim, deadline: now + WITCH_MS };
  }
  return dawn({ ...s, victim, extraVictim }, false, null, now);
}

/** หมาป่าที่กัดคืนนี้ (ไม่ป่วย) */
const killers = (s: WerewolfState) =>
  s.alive.filter((p) => isWolf(s, p) && nightActionOf(s, p) === 'kill');

/**
 * ฝูงเลือกตรงกันแล้วหรือยัง — ทุกตัวที่กัดได้กดแล้วและเลือกคนเดียวกัน (รวมข้ามพร้อมกัน)
 * คืนที่ลูกหมาป่าตาย (กัด 2 คน) ไม่ต้องตรงกัน
 */
function packAgrees(s: WerewolfState): boolean {
  const pack = killers(s);
  if (s.cubRage || pack.length <= 1) return true;
  if (!pack.every((p) => p in s.acts)) return false;
  return new Set(pack.map((p) => s.acts[p] ?? null)).size === 1;
}

/** คืนจบเมื่อทุกคนกดครบและฝูงเลือกตรงกัน (ไม่ตรงกัน = รอจนหมดเวลา) */
const nightDone = (s: WerewolfState) => s.alive.every((p) => p in s.acts) && packAgrees(s);

/** หมาป่าเปลี่ยนเป้าได้ตลอดคืนจนกว่าฝูงจะเลือกตรงกัน */
const canChangeKill = (s: WerewolfState, p: PlayerId) =>
  p in s.acts && killers(s).includes(p) && !packAgrees(s);

function maybeEndNight(s: WerewolfState, now: number): WerewolfState {
  return s.phase === 'night' && nightDone(s) ? resolveNight(s, now) : s;
}

function dawn(
  s: WerewolfState,
  save: boolean,
  poison: PlayerId | null,
  now: number,
): WerewolfState {
  const actor = (role: RoleId) => s.alive.find((p) => s.roles[p] === role);
  const doctor = aliveWith(s, 'doctor')[0];
  const shielded = doctor ? (s.acts[doctor] ?? null) : null;
  // นายพราน (huntress) ยิงได้ครั้งเดียว — บอดีการ์ดปกป้องได้เหมือนโดนหมาป่า
  const huntress = actor('huntress');
  const snipe = huntress && !s.huntressUsed ? (s.acts[huntress] ?? null) : null;
  // นักบวชอวยพรได้ครั้งเดียว — คุ้มครองตั้งแต่คืนนี้จนกว่าจะถูกใช้
  const priest = actor('priest');
  const blessing = priest && !s.priestUsed ? (s.acts[priest] ?? null) : null;
  let blessed = s.blessed ?? blessing;
  let roles = s.roles;
  let wounded: PlayerId | null = null;
  let sick = false;
  const victims: { id: PlayerId; cause: DeathCause }[] = [];
  // หนุ่มถึกที่ถูกกัดเมื่อคืนก่อนตายเช้านี้ (กันไม่ได้)
  if (s.wounded && isAlive(s, s.wounded)) victims.push({ id: s.wounded, cause: 'wolves' });
  const add = (id: PlayerId | null, cause: DeathCause) => {
    if (!id || !isAlive(s, id) || victims.some((v) => v.id === id)) return;
    if (id === blessed) {
      blessed = null;
      return;
    }
    if (cause === 'wolves') {
      const role = roles[id];
      if (role === 'cursed') {
        roles = { ...roles, [id]: 'werewolf' };
        return;
      }
      if (role === 'toughguy' && id !== s.wounded) {
        wounded = id;
        return;
      }
      if (role === 'diseased') sick = true;
    }
    victims.push({ id, cause });
  };
  if (s.victim !== shielded && !save) add(s.victim, 'wolves');
  if (s.extraVictim !== shielded) add(s.extraVictim, 'wolves');
  if (snipe !== shielded) add(snipe, 'sniped');
  add(poison, 'poison');
  // ผู้เผยตัวตน: ชี้หมาป่า = หมาป่าตาย ชี้ผิด = ตัวเองตาย
  const revealer = actor('revealer');
  const pointed = revealer ? (s.acts[revealer] ?? null) : null;
  if (revealer && pointed && isAlive(s, pointed)) {
    add(isWolf(s, pointed) ? pointed : revealer, 'revealed');
  }

  const day = s.day + 1;
  const died = s.players.filter((p) => victims.some((v) => v.id === p));
  const killed = kill(
    {
      ...s,
      day,
      roles,
      acts: {},
      victim: null,
      extraVictim: null,
      potions: {
        heal: s.potions.heal && !save,
        poison: s.potions.poison && poison === null,
      },
      huntressUsed: s.huntressUsed || snipe !== null,
      priestUsed: s.priestUsed || blessing !== null,
      blessed,
      wounded,
      wolvesSick: sick,
      cubRage: false,
      lastProtected: shielded,
      events: [...s.events, { type: 'dawn', day, died }],
    },
    victims,
  );
  // จอมเวทสาปใบ้คนที่ยังมีชีวิตตอนเช้า
  const spellcaster = actor('spellcaster');
  const hex = spellcaster ? (s.acts[spellcaster] ?? null) : null;
  const silenced = hex && killed.alive.includes(hex) ? hex : null;
  // แม่หมอไล่คนที่ยังมีชีวิตออกจากหมู่บ้าน 1 วัน
  const oldhag = actor('oldhag');
  const exile = oldhag ? (s.acts[oldhag] ?? null) : null;
  const banished = exile && killed.alive.includes(exile) ? exile : null;
  const next: WerewolfState = {
    ...killed,
    silenced,
    banished,
    events: [
      ...killed.events,
      ...(silenced ? [{ type: 'silenced' as const, day, target: silenced }] : []),
      ...(banished ? [{ type: 'banished' as const, day, target: banished }] : []),
    ],
  };
  return afterDeaths(next, 'day', now);
}

// ---------- กลางวัน ----------

function openVoting(s: WerewolfState, candidates: PlayerId[], now: number): WerewolfState {
  return { ...s, phase: 'voting', deadline: now + VOTE_MS, voting: { candidates, ballots: {} } };
}

/**
 * ปิดโหวตเสนอชื่อ: เสียงงด/ไม่โหวต นับเป็นฝ่าย "ไม่เสนอใคร"
 * คะแนนสูงสุดต้องมากกว่าฝ่ายนั้นถึงจะขึ้นแท่น (A 1 เสียง งด 3 = ไม่มีใครขึ้น)
 * คะแนนสูงสุดเสมอกันหลายคน = โหวตใหม่ครั้งเดียวเฉพาะคนที่เสมอ เสมออีก = ไม่มีใครขึ้น
 */
function closeVoting(s: WerewolfState, now: number, force: boolean): WerewolfState {
  const voting = s.voting ?? { candidates: s.alive, ballots: {} };
  const voters = nominators(s);
  if (!force && !voters.every((p) => p in voting.ballots)) return s;
  const round: VoteRound = {
    candidates: voting.candidates,
    ballots: Object.fromEntries(voters.map((p) => [p, voting.ballots[p] ?? null])),
  };
  const counts = new Map(voting.candidates.filter((c) => isAlive(s, c)).map((c) => [c, 0]));
  for (const [voter, t] of Object.entries(round.ballots)) {
    if (t != null && counts.has(t)) counts.set(t, (counts.get(t) ?? 0) + weight(s, voter));
  }
  const cast = [...counts.values()].reduce((a, b) => a + b, 0);
  const nobody = weightOf(s, voters) - cast;
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, n]) => n === top && n > 0).map(([c]) => c);
  const closed = { ...s, voteRounds: [...s.voteRounds, round], voting: null };

  if (top <= nobody || leaders.length === 0) return noNominee(closed, now);
  if (leaders.length > 1) {
    return s.voteRounds.length === 0 ? openVoting(closed, leaders, now) : noNominee(closed, now);
  }
  const target = leaders[0] as PlayerId;
  return {
    ...closed,
    phase: 'defense',
    deadline: now + DEFENSE_MS,
    trial: { target, ballots: {} },
    events: [...closed.events, { type: 'nominated', day: s.day, target }],
  };
}

function noNominee(s: WerewolfState, now: number): WerewolfState {
  return goTo(
    { ...s, events: [...s.events, { type: 'nominated', day: s.day, target: null }] },
    'night',
    now,
  );
}

function openTrial(s: WerewolfState, now: number): WerewolfState {
  return { ...s, phase: 'trial', deadline: now + TRIAL_MS };
}

/** ปิดโหวตยืนยัน: ประหารเมื่อเสียง "ประหาร" เกินครึ่งของคนที่โหวตได้ (ไม่โหวต = ไม่ประหาร) */
function closeTrial(s: WerewolfState, now: number, force: boolean): WerewolfState {
  const trial = s.trial;
  if (!trial) return goTo(s, 'night', now);
  const voters = jurors(s);
  if (!force && !voters.every((p) => p in trial.ballots)) return s;
  const ballots = Object.fromEntries(voters.map((p) => [p, trial.ballots[p] ?? null]));
  const yes = weightOf(
    s,
    voters.filter((p) => ballots[p] === true),
  );
  const total = weightOf(s, voters);
  const closed: WerewolfState = {
    ...s,
    trial: null,
    lastTrial: { target: trial.target, ballots },
  };
  if (yes * 2 > total) return execute(closed, trial.target, yes, total, now);
  return goTo(
    {
      ...closed,
      events: [...closed.events, { type: 'spared', day: s.day, target: trial.target, yes, total }],
    },
    'night',
    now,
  );
}

function execute(
  s: WerewolfState,
  target: PlayerId,
  yes: number,
  total: number,
  now: number,
): WerewolfState {
  const role = s.roles[target];
  if (target === s.blessed) {
    return goTo(
      {
        ...s,
        blessed: null,
        events: [...s.events, { type: 'blessed', day: s.day, target }],
      },
      'night',
      now,
    );
  }
  if (role === 'prince' && !s.princeRevealed) {
    return goTo(
      {
        ...s,
        princeRevealed: true,
        events: [...s.events, { type: 'prince', day: s.day, target }],
      },
      'night',
      now,
    );
  }
  const killed = kill(
    { ...s, events: [...s.events, { type: 'lynch', day: s.day, target, yes, total }] },
    [{ id: target, cause: 'lynch' }],
  );
  if (role === 'tanner') return endGame(killed, 'tanner', 'tanner-lynched', [target]);
  return afterDeaths(killed, 'night', now);
}

function shoot(s: WerewolfState, target: PlayerId | null, now: number): WerewolfState {
  const [by, ...rest] = s.hunters;
  if (by === undefined) return afterDeaths(s, s.afterHunter, now);
  const shot = kill(
    {
      ...s,
      hunters: rest,
      events: [...s.events, { type: 'shot', day: s.day, by, target }],
    },
    target ? [{ id: target, cause: 'shot' }] : [],
  );
  return afterDeaths(shot, s.afterHunter, now);
}

// ---------- view ----------

const publicCause = (c: DeathCause): PublicCause =>
  c === 'wolves' || c === 'poison' || c === 'sniped' || c === 'revealed' ? 'night' : c;

function promptFor(s: WerewolfState, p: PlayerId): Prompt | null {
  if (s.phase === 'hunter') {
    return s.hunters[0] === p ? { kind: 'hunter', targets: s.alive.filter((q) => q !== p) } : null;
  }
  if (!isAlive(s, p)) return null;
  if (s.phase === 'witch' && s.roles[p] === 'witch') {
    return {
      kind: 'witch',
      victim: s.victim,
      canSave: s.potions.heal && s.victim !== null,
      canPoison: s.potions.poison,
      targets: s.alive.filter((q) => q !== p),
    };
  }
  if (s.phase !== 'night' && s.phase !== 'witch') return null;
  if (s.day === 1 && s.roles[p] === 'cupid') {
    return { kind: 'cupid', targets: s.alive, chosen: s.lovers };
  }
  return {
    kind: 'night',
    action: nightActionOf(s, p),
    targets: nightTargets(s, p),
    acted: p in s.acts,
    chosen: s.acts[p] ?? null,
    canChange: canChangeKill(s, p),
  };
}

function youFor(s: WerewolfState, viewer: PlayerId): YouView {
  if (viewer === s.moderator) {
    return {
      role: 'moderator',
      acts: s.acts,
      victim: s.victim,
      lovers: s.lovers,
      potions: s.potions,
    };
  }
  const role = s.roles[viewer];
  if (role === undefined || !s.players.includes(viewer)) return { role: 'spectator' };
  const nightNow = s.phase === 'night' || s.phase === 'witch';
  return {
    role,
    team: teamOf(role),
    alive: isAlive(s, viewer),
    prompt: promptFor(s, viewer),
    lovers: s.lovers && (s.lovers.includes(viewer) || role === 'cupid') ? s.lovers : null,
    inspections: s.inspections.filter((i) => i.by === viewer),
    pack:
      isWolfRole(role) && nightNow
        ? s.alive
            .filter((p) => isWolf(s, p))
            .map((p) => ({ id: p, acted: p in s.acts, target: s.acts[p] ?? null }))
        : null,
    potions: role === 'witch' ? s.potions : null,
    lastProtected: role === 'doctor' ? s.lastProtected : null,
  };
}

/** บทบาทของ p ที่ viewer รู้ */
function knownRole(s: WerewolfState, viewer: PlayerId, p: PlayerId): RoleId | null {
  const role = s.roles[p] ?? null;
  const mine = s.roles[viewer];
  const inGame = s.players.includes(viewer);
  // ไม่เปิดบทบาทคนตาย (รวมถึงคนตายเองก็ไม่เห็นของคนอื่น) จนจบเกม
  if (s.phase === 'over' || viewer === s.moderator || p === viewer) return role;
  if (role === 'prince' && s.princeRevealed) return role;
  if (!inGame || role === null || mine === undefined) return null;
  // หมาป่ารู้จักกันเอง คนทรยศรู้ว่าใครเป็นหมาป่า (แต่หมาป่าไม่รู้จักคนทรยศ)
  if (isWolfRole(role) && (isWolfRole(mine) || mine === 'minion')) return role;
  // ภราดรแห่งเมสันรู้จักกันเอง
  if (role === 'mason' && mine === 'mason') return role;
  return null;
}

export function createWerewolf(): GameDefinition<
  WerewolfState,
  WerewolfAction,
  WerewolfView,
  WerewolfOptions
> {
  return {
    id: 'werewolf',
    minPlayers: MIN_PLAYERS,
    maxPlayers: MAX_PLAYERS,
    actionSchema,
    optionsSchema,
    defaultOptions: { dayMs: DEFAULT_DAY_MS, nightMs: DEFAULT_NIGHT_MS },
    hostModerates: (options) => options.moderator !== undefined,
    moderatorFor: (options) => options.moderator ?? null,

    setup(players, options, rng, now, ctx) {
      return newGame(
        players,
        {
          dayMs: options.dayMs,
          nightMs: options.nightMs,
          customDeck: options.deck ?? null,
          rounds: options.rounds ?? null,
          moderator: ctx?.moderator ?? null,
        },
        { scores: {}, round: 1 },
        rng,
        now,
      );
    },

    validate(state, action, by, ctx) {
      // START_VOTE = เริ่มโหวตเสนอชื่อ (กลางวัน) หรือข้ามช่วงแก้ตัวไปโหวตยืนยัน
      const hostAction = action.type === 'START_VOTE' || action.type === 'NEXT_ROUND';
      if (hostAction) {
        // host หรือผู้ดำเนินเกม (อาจเป็นคนอื่นที่ host เลือก)
        if (by !== ctx.hostId && by !== state.moderator) return WerewolfError.NotHost;
      } else if (!state.players.includes(by)) {
        return WerewolfError.NotAPlayer;
      }
      // นายพรานยิงหลังตาย — action อื่นต้องยังมีชีวิต
      if (!hostAction && action.type !== 'SHOOT' && !isAlive(state, by)) return WerewolfError.Dead;

      switch (action.type) {
        case 'NIGHT': {
          if (state.phase !== 'night') return WerewolfError.WrongPhase;
          if (by in state.acts && !canChangeKill(state, by)) return WerewolfError.AlreadyActed;
          if (cupidTurn(state, by)) return WerewolfError.WrongPhase;
          if (action.target === null) return null;
          if (state.roles[by] === 'doctor' && action.target === state.lastProtected) {
            return WerewolfError.SameProtect;
          }
          return nightTargets(state, by).includes(action.target) ? null : WerewolfError.BadTarget;
        }
        case 'CUPID':
          if (state.phase !== 'night' || !cupidTurn(state, by)) return WerewolfError.WrongPhase;
          if (by in state.acts) return WerewolfError.AlreadyActed;
          if (action.a === action.b || !isAlive(state, action.a) || !isAlive(state, action.b)) {
            return WerewolfError.BadTarget;
          }
          return null;
        case 'WITCH':
          if (state.phase !== 'witch' || state.roles[by] !== 'witch') {
            return WerewolfError.WrongPhase;
          }
          if (action.save && (!state.potions.heal || state.victim === null)) {
            return WerewolfError.NoPotion;
          }
          if (action.poison !== null) {
            if (!state.potions.poison) return WerewolfError.NoPotion;
            if (action.poison === by || !isAlive(state, action.poison)) {
              return WerewolfError.BadTarget;
            }
          }
          return null;
        case 'SHOOT':
          if (state.phase !== 'hunter') return WerewolfError.WrongPhase;
          if (state.hunters[0] !== by) return WerewolfError.NotHunter;
          if (action.target !== null && (action.target === by || !isAlive(state, action.target))) {
            return WerewolfError.BadTarget;
          }
          return null;
        case 'START_VOTE':
          return state.phase === 'day' || state.phase === 'defense'
            ? null
            : WerewolfError.WrongPhase;
        case 'TRIAL':
          if (state.phase !== 'trial' || state.trial === null) return WerewolfError.WrongPhase;
          if (by === state.trial.target) return WerewolfError.OnTrial;
          if (by === state.banished) return WerewolfError.Banished;
          if (by in state.trial.ballots) return WerewolfError.AlreadyVoted;
          if (state.roles[by] === 'pacifist' && action.kill) return WerewolfError.Pacifist;
          if (state.roles[by] === 'idiot' && !action.kill) return WerewolfError.Idiot;
          return null;
        case 'VOTE': {
          if (state.phase !== 'voting' || state.voting === null) return WerewolfError.WrongPhase;
          if (by === state.banished) return WerewolfError.Banished;
          if (by in state.voting.ballots) return WerewolfError.AlreadyVoted;
          if (action.target === null) return null;
          if (action.target === by) return WerewolfError.CannotVoteSelf;
          const ok =
            state.voting.candidates.includes(action.target) && isAlive(state, action.target);
          return ok ? null : WerewolfError.NotACandidate;
        }
        case 'NEXT_ROUND':
          if (state.phase !== 'over') return WerewolfError.WrongPhase;
          if (state.players.length < MIN_PLAYERS) return WerewolfError.NotEnoughPlayers;
          return null;
      }
    },

    apply(state, action, by, now, rng) {
      switch (action.type) {
        case 'NIGHT': {
          const acted = { ...state, acts: { ...state.acts, [by]: action.target } };
          // พลังส่องรู้ผลทันที
          const result =
            action.target === null
              ? null
              : inspect(state, by, action.target, nightActionOf(state, by));
          const seen = result ? { ...acted, inspections: [...state.inspections, result] } : acted;
          return maybeEndNight(seen, now);
        }
        case 'CUPID':
          return maybeEndNight(
            { ...state, lovers: [action.a, action.b], acts: { ...state.acts, [by]: null } },
            now,
          );
        case 'WITCH':
          return dawn(state, action.save, action.poison, now);
        case 'SHOOT':
          return shoot(state, action.target, now);
        case 'START_VOTE':
          return state.phase === 'defense'
            ? openTrial(state, now)
            : openVoting(state, candidatesOf(state), now);
        case 'TRIAL': {
          const trial = state.trial;
          if (trial === null) return state;
          return closeTrial(
            { ...state, trial: { ...trial, ballots: { ...trial.ballots, [by]: action.kill } } },
            now,
            false,
          );
        }
        case 'VOTE': {
          const voting = state.voting;
          if (voting === null) return state;
          return closeVoting(
            {
              ...state,
              voting: { ...voting, ballots: { ...voting.ballots, [by]: action.target } },
            },
            now,
            false,
          );
        }
        case 'NEXT_ROUND': {
          // จบแมตช์แล้ว = เริ่มแมตช์ใหม่ ล้างคะแนน
          const fresh = isMatchOver(state);
          return newGame(
            state.players,
            state,
            { scores: fresh ? {} : state.scores, round: fresh ? 1 : state.round + 1 },
            rng,
            now,
          );
        }
      }
    },

    playerView(state, viewer): WerewolfView {
      const voting = state.voting;
      const nightNow = state.phase === 'night' || state.phase === 'witch';
      return {
        phase: state.phase === 'witch' ? 'night' : state.phase,
        me: viewer,
        you: youFor(state, viewer),
        day: state.day,
        deadline: state.deadline,
        players: state.players.map((p) => {
          const death = state.deaths[p];
          return {
            id: p,
            alive: isAlive(state, p),
            role: knownRole(state, viewer, p),
            cause: death ? publicCause(death.cause) : null,
          };
        }),
        deck: state.deck,
        nightProgress: nightNow
          ? {
              acted: state.alive.filter((p) => p in state.acts).length,
              total: state.alive.length,
            }
          : null,
        hunter: state.phase === 'hunter' ? (state.hunters[0] ?? null) : null,
        silenced: state.silenced,
        banished: state.banished,
        trial: state.trial
          ? {
              target: state.trial.target,
              eligible: weightOf(state, jurors(state)),
              voted: Object.keys(state.trial.ballots).filter((p) => isAlive(state, p)),
              iVoted: viewer in state.trial.ballots,
              myVote: state.trial.ballots[viewer] ?? null,
            }
          : null,
        lastTrial: state.lastTrial,
        vote: voting
          ? {
              round: state.voteRounds.length + 1,
              candidates: voting.candidates,
              voted: Object.keys(voting.ballots).filter((p) => isAlive(state, p)),
              iVoted: viewer in voting.ballots,
              myVote: voting.ballots[viewer] ?? null,
              eligible: weightOf(state, nominators(state)),
            }
          : null,
        voteRounds: state.voteRounds,
        events: state.events,
        result: state.result,
        reveal:
          state.phase === 'over'
            ? { roles: state.roles, lovers: state.lovers, deaths: state.deaths }
            : null,
        scores: state.scores,
        round: state.round,
        rounds: state.rounds,
        matchOver: isMatchOver(state),
      };
    },

    nextDeadline: (state) => state.deadline,

    onDeadline(state, now) {
      switch (state.phase) {
        case 'night':
          return resolveNight(state, now);
        case 'witch':
          return dawn(state, false, null, now);
        case 'hunter':
          return shoot(state, null, now);
        case 'day':
          return openVoting(state, candidatesOf(state), now);
        case 'voting':
          return closeVoting(state, now, true);
        case 'defense':
          return openTrial(state, now);
        case 'trial':
          return closeTrial(state, now, true);
        default:
          return { ...state, deadline: null };
      }
    },

    onPlayerLeave(state, player, now) {
      if (!state.players.includes(player)) return state;
      const players = state.players.filter((p) => p !== player);
      if (state.phase === 'over') return { ...state, players };

      const wasHunting = state.hunters[0] === player;
      let s: WerewolfState = {
        ...state,
        players,
        hunters: state.hunters.filter((p) => p !== player),
      };
      if (isAlive(state, player)) {
        s = kill({ ...s, events: [...s.events, { type: 'left', day: s.day, target: player }] }, [
          { id: player, cause: 'left' },
        ]);
      }
      const win = winnerOf(s);
      if (win && s.phase !== 'hunter') return endGame(s, win.team, win.reason);

      switch (s.phase) {
        case 'night':
          return maybeEndNight(s, now);
        case 'witch':
          return aliveWith(s, 'witch').length === 0 ? dawn(s, false, null, now) : s;
        case 'hunter':
          return wasHunting || s.hunters.length === 0 ? afterDeaths(s, s.afterHunter, now) : s;
        case 'voting': {
          if (!s.voting) return s;
          const ballots = Object.fromEntries(
            Object.entries(s.voting.ballots).filter(([p]) => p !== player),
          );
          return closeVoting({ ...s, voting: { ...s.voting, ballots } }, now, false);
        }
        case 'defense':
        case 'trial': {
          // คนบนแท่นออกไป = จบการพิจารณา เข้ากลางคืน
          if (!s.trial || s.trial.target === player) {
            return goTo({ ...s, trial: null }, 'night', now);
          }
          if (s.phase === 'defense') return s;
          const ballots = Object.fromEntries(
            Object.entries(s.trial.ballots).filter(([p]) => p !== player),
          );
          return closeTrial({ ...s, trial: { ...s.trial, ballots } }, now, false);
        }
        default:
          return s;
      }
    },

    bot: createWerewolfBot(),

    // จบเกมแล้วยังรับ NEXT_ROUND ได้ — จบจริงเมื่อคนไม่พอเล่นเกมใหม่
    isOver: (state) => state.phase === 'over' && state.players.length < MIN_PLAYERS,
  };
}
