import { z } from 'zod';
import type { GameDefinition, PlayerId, Rng } from '@batonboard/engine';
import {
  DEFAULT_DAY_MS,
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
  VOTE_MS,
  WerewolfError,
  WITCH_MS,
} from './constants';
import { createWerewolfBot } from './bot';
import { isMatchOver } from './match';
import { countRoles, dealtDeck, looksLikeWolf, presetDeck, ROLE_IDS, ROLES, teamOf } from './roles';
import type { RoleCounts, RoleId, Team } from './roles';
import type {
  DeathCause,
  GameEvent,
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
const isWolf = (s: WerewolfState, p: PlayerId) => s.roles[p] === 'werewolf';

/** คืนแรก กามเทพผูกคู่รักแทนการกดตามปกติ */
const cupidTurn = (s: WerewolfState, p: PlayerId) =>
  s.day === 1 && s.roles[p] === 'cupid' && s.lovers === null;

/** เป้าที่เลือกได้ตอนกลางคืน */
function nightTargets(s: WerewolfState, by: PlayerId): PlayerId[] {
  switch (ROLES[s.roles[by] ?? 'villager'].night) {
    case 'kill':
      return s.alive.filter((p) => !isWolf(s, p));
    case 'protect':
      return s.alive.filter((p) => p !== s.lastProtected);
    case 'inspect':
    case 'dream':
      return s.alive.filter((p) => p !== by);
  }
}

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
    phase: 'night',
    players,
    roles: Object.fromEntries(players.map((p, i) => [p, shuffled[i] ?? 'villager'])),
    alive: players,
    deaths: {},
    deck: countRoles(hand),
    day: 1,
    deadline: now + base.nightMs,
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
  const queue = [...victims];
  for (let next = queue.shift(); next; next = queue.shift()) {
    const { id, cause } = next;
    if (!alive.includes(id)) continue;
    alive = alive.filter((p) => p !== id);
    deaths[id] = { day: s.day, cause };
    if (s.roles[id] === 'hunter' && cause !== 'left') hunters.push(id);
    const partner = s.lovers?.includes(id) ? s.lovers.find((p) => p !== id) : undefined;
    if (partner && alive.includes(partner) && cause !== 'left') {
      queue.push({ id: partner, cause: 'heartbreak' });
      events.push({ type: 'heartbreak', day: s.day, target: partner });
    }
  }
  return { ...s, alive, deaths, hunters, events };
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
    hunters: [],
    result: { winner: team, winners, points, reason },
    scores,
  };
}

function goTo(s: WerewolfState, next: 'day' | 'night', now: number): WerewolfState {
  if (next === 'day') {
    return { ...s, phase: 'day', deadline: now + s.dayMs, voting: null, voteRounds: [] };
  }
  return {
    ...s,
    phase: 'night',
    day: s.day + 1,
    deadline: now + s.nightMs,
    acts: {},
    victim: null,
    voting: null,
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

/** หมาป่ากัดคนที่ได้เสียงมากสุด เสมอ = คนที่อยู่ก่อนในลำดับผู้เล่น (ไม่สุ่ม เพราะ onDeadline ไม่มี rng) */
function wolfVictim(s: WerewolfState): PlayerId | null {
  const counts = new Map<PlayerId, number>();
  for (const w of s.alive.filter((p) => isWolf(s, p))) {
    const t = s.acts[w];
    if (t && isAlive(s, t) && !isWolf(s, t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  let best: PlayerId | null = null;
  for (const p of s.players) {
    if ((counts.get(p) ?? 0) > (best ? (counts.get(best) ?? 0) : 0)) best = p;
  }
  return best;
}

function resolveNight(s: WerewolfState, now: number): WerewolfState {
  const victim = wolfVictim(s);
  const witch = aliveWith(s, 'witch')[0];
  if (witch && (s.potions.heal || s.potions.poison)) {
    return { ...s, phase: 'witch', victim, deadline: now + WITCH_MS };
  }
  return dawn({ ...s, victim }, false, null, now);
}

const nightDone = (s: WerewolfState) => s.alive.every((p) => p in s.acts);

function maybeEndNight(s: WerewolfState, now: number): WerewolfState {
  return s.phase === 'night' && nightDone(s) ? resolveNight(s, now) : s;
}

function dawn(
  s: WerewolfState,
  save: boolean,
  poison: PlayerId | null,
  now: number,
): WerewolfState {
  const doctor = aliveWith(s, 'doctor')[0];
  const shielded = doctor ? (s.acts[doctor] ?? null) : null;
  const victims: { id: PlayerId; cause: DeathCause }[] = [];
  if (s.victim && s.victim !== shielded && !save) victims.push({ id: s.victim, cause: 'wolves' });
  if (poison && poison !== victims[0]?.id) victims.push({ id: poison, cause: 'poison' });
  const died = s.players.filter((p) => victims.some((v) => v.id === p));
  const event: GameEvent = { type: 'dawn', day: s.day, died };
  const next = kill(
    {
      ...s,
      acts: {},
      victim: null,
      potions: {
        heal: s.potions.heal && !save,
        poison: s.potions.poison && poison === null,
      },
      lastProtected: shielded,
      events: [...s.events, event],
    },
    victims,
  );
  return afterDeaths(next, 'day', now);
}

// ---------- กลางวัน ----------

function openVoting(s: WerewolfState, candidates: PlayerId[], now: number): WerewolfState {
  return { ...s, phase: 'voting', deadline: now + VOTE_MS, voting: { candidates, ballots: {} } };
}

function tally(s: WerewolfState, round: VoteRound): Map<PlayerId, number> {
  const counts = new Map(round.candidates.filter((c) => isAlive(s, c)).map((c) => [c, 0]));
  for (const p of s.alive) {
    const t = round.ballots[p];
    if (t != null && counts.has(t)) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return counts;
}

/** ปิดรอบโหวต: เสียงมากสุดคนเดียวถูกประหาร เสมอรอบแรก = โหวตใหม่เฉพาะคนที่เสมอ เสมออีก = ไม่ประหาร */
function closeVoting(s: WerewolfState, now: number, force: boolean): WerewolfState {
  const voting = s.voting ?? { candidates: s.alive, ballots: {} };
  if (!force && !s.alive.every((p) => p in voting.ballots)) return s;
  const round: VoteRound = {
    candidates: voting.candidates,
    ballots: Object.fromEntries(s.alive.map((p) => [p, voting.ballots[p] ?? null])),
  };
  const counts = tally(s, round);
  const top = Math.max(0, ...counts.values());
  const leaders = [...counts].filter(([, n]) => n === top && n > 0).map(([c]) => c);
  const closed = { ...s, voteRounds: [...s.voteRounds, round], voting: null };
  if (leaders.length > 1 && s.voteRounds.length === 0) return openVoting(closed, leaders, now);
  return lynch(closed, leaders.length === 1 ? (leaders[0] as PlayerId) : null, now);
}

function lynch(s: WerewolfState, target: PlayerId | null, now: number): WerewolfState {
  const event = (e: GameEvent) => ({ ...s, events: [...s.events, e] });
  if (target === null)
    return goTo(event({ type: 'lynch', day: s.day, target: null }), 'night', now);
  const role = s.roles[target];
  if (role === 'prince' && !s.princeRevealed) {
    return goTo(
      { ...event({ type: 'prince', day: s.day, target }), princeRevealed: true },
      'night',
      now,
    );
  }
  const killed = kill(event({ type: 'lynch', day: s.day, target }), [
    { id: target, cause: 'lynch' },
  ]);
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
  c === 'wolves' || c === 'poison' ? 'night' : c;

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
    action: ROLES[s.roles[p] ?? 'villager'].night,
    targets: nightTargets(s, p),
    acted: p in s.acts,
    chosen: s.acts[p] ?? null,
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
    inspections: role === 'seer' ? s.inspections : [],
    pack:
      role === 'werewolf' && nightNow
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
  // หมาป่ารู้จักกันเอง คนทรยศรู้ว่าใครเป็นหมาป่า (แต่หมาป่าไม่รู้จักคนทรยศ)
  if (inGame && role === 'werewolf' && (mine === 'werewolf' || mine === 'minion')) return role;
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
          if (by in state.acts) return WerewolfError.AlreadyActed;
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
          return state.phase === 'day' ? null : WerewolfError.WrongPhase;
        case 'VOTE': {
          if (state.phase !== 'voting' || state.voting === null) return WerewolfError.WrongPhase;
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
          const seen =
            state.roles[by] === 'seer' && action.target !== null
              ? {
                  ...acted,
                  inspections: [
                    ...state.inspections,
                    {
                      day: state.day,
                      target: action.target,
                      wolf: looksLikeWolf(state.roles[action.target] ?? 'villager'),
                    },
                  ],
                }
              : acted;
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
          return openVoting(state, state.alive, now);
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
        vote: voting
          ? {
              round: state.voteRounds.length + 1,
              candidates: voting.candidates,
              voted: Object.keys(voting.ballots).filter((p) => isAlive(state, p)),
              iVoted: viewer in voting.ballots,
              myVote: voting.ballots[viewer] ?? null,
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
          return openVoting(state, state.alive, now);
        case 'voting':
          return closeVoting(state, now, true);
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
        default:
          return s;
      }
    },

    bot: createWerewolfBot(),

    // จบเกมแล้วยังรับ NEXT_ROUND ได้ — จบจริงเมื่อคนไม่พอเล่นเกมใหม่
    isOver: (state) => state.phase === 'over' && state.players.length < MIN_PLAYERS,
  };
}
