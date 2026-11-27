import { describe, expect, it } from 'vitest';
import { createRng, startGame } from '@batonboard/engine';
import {
  act,
  expire,
  game,
  HOST,
  lynch,
  night,
  reject,
  skipDay,
  T0,
  trialAll,
  voteAll,
  withRoles,
} from './fixtures';
import { WerewolfError } from './constants';
import type { RoleId } from './roles';
import type { WerewolfState } from './types';

const VILLAGE6: RoleId[] = ['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager'];

describe('แจกไพ่และเริ่มเกม', () => {
  it('เริ่มด้วยกลางวันที่ 1 (คุยกันก่อน) แจกครบ มีหมาป่า และผลซ้ำได้ด้วย seed เดิม', () => {
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const one = startGame(game, players, game.defaultOptions, createRng(42), T0);
    const two = startGame(game, players, game.defaultOptions, createRng(42), T0);
    if (!one.ok || !two.ok) throw new Error('start failed');
    expect(one.value.roles).toEqual(two.value.roles);
    const roles = Object.values(one.value.roles);
    expect(roles).toHaveLength(7);
    expect(roles.filter((r) => r === 'werewolf')).toHaveLength(2);
    expect(one.value.phase).toBe('day');
    expect(one.value.day).toBe(1);
    expect(one.value.deadline).toBe(T0 + game.defaultOptions.dayMs);
  });

  it('กองที่จัดเอง: ไพ่ไม่พอเติมชาวบ้าน', () => {
    const players = ['a', 'b', 'c', 'd', 'e', 'f'];
    const options = { ...game.defaultOptions, deck: { werewolf: 1, seer: 1 } };
    const r = startGame(game, players, options, createRng(3), T0);
    if (!r.ok) throw new Error(r.error);
    expect(r.value.deck).toEqual({ werewolf: 1, seer: 1, villager: 4 });
  });

  it('ตั้งค่าที่ไม่มีหมาป่าถูกปฏิเสธ', () => {
    const options = { ...game.defaultOptions, deck: { seer: 1, villager: 4 } };
    const r = startGame(game, ['a', 'b', 'c', 'd', 'e'], options, createRng(1), T0);
    expect(r).toEqual({ ok: false, error: 'invalid-options' });
  });

  it('กลางวันแรกไม่มีใครถูกเสนอชื่อ → คืนที่ 1 → เช้าวันที่ 2', () => {
    let s = skipDay(withRoles(VILLAGE6));
    expect(s.phase).toBe('night');
    expect(s.day).toBe(1);
    expect(s.events).toEqual([{ type: 'nominated', day: 1, target: null }]);
    s = night(s, { p0: 'p1' });
    expect(s.phase).toBe('day');
    expect(s.day).toBe(2);
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 2, died: ['p1'] });
  });
});

describe('กลางคืน', () => {
  it('หมาป่ากัด → เช้ามาคนนั้นตาย บันทึกไม่บอกสาเหตุ', () => {
    const s = night(skipDay(withRoles(VILLAGE6)), { p0: 'p1' });
    expect(s.alive).not.toContain('p1');
    expect(game.playerView(s, 'p2').players.find((p) => p.id === 'p1')?.cause).toBe('night');
  });

  it('คืนจะจบเมื่อทุกคนกดครบ หรือหมดเวลา (ไม่กด = ข้าม)', () => {
    let s = act(skipDay(withRoles(VILLAGE6)), 'p0', { type: 'NIGHT', target: 'p2' });
    expect(s.phase).toBe('night');
    s = expire(s);
    expect(s.phase).toBe('day');
    expect(s.alive).not.toContain('p2');
  });

  it('หมาป่ากดคนละเป้า: เสียงมากสุด เสมอ = คนที่อยู่ก่อนในลำดับ', () => {
    const roles: RoleId[] = [
      'werewolf',
      'werewolf',
      'werewolf',
      'villager',
      'villager',
      'villager',
      'villager',
    ];
    // ไม่ตรงกัน = รอจนหมดเวลาแล้วนับเสียง
    const s1 = expire(night(skipDay(withRoles(roles)), { p0: 'p5', p1: 'p5', p2: 'p4' }));
    expect(s1.alive).not.toContain('p5');
    const s2 = expire(night(skipDay(withRoles(roles)), { p0: 'p5', p1: 'p4' }));
    expect(s2.alive).not.toContain('p4');
    expect(s2.alive).toContain('p5');
  });

  it('บอดีการ์ดปกป้องคนที่ถูกกัด = ไม่มีใครตาย และคืนถัดไปปกป้องคนเดิมไม่ได้', () => {
    let s = skipDay(
      withRoles(['werewolf', 'doctor', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p2', p1: 'p2' });
    expect(s.alive).toHaveLength(6);
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 2, died: [] });
    s = skipDay(s);
    expect(s.phase).toBe('night');
    expect(reject(s, 'p1', { type: 'NIGHT', target: 'p2' })).toBe(WerewolfError.SameProtect);
    expect(game.playerView(s, 'p1').you).toMatchObject({ lastProtected: 'p2' });
    // ปกป้องตัวเองได้ แต่ซ้ำคืนถัดไปไม่ได้
    s = skipDay(night(s, { p1: 'p1' }));
    expect(reject(s, 'p1', { type: 'NIGHT', target: 'p1' })).toBe(WerewolfError.SameProtect);
  });

  it('ผู้หยั่งรู้เห็นผลทันที: ผู้ต้องสาปดูเหมือนหมาป่า คนทรยศดูเหมือนชาวบ้าน', () => {
    let s = skipDay(
      withRoles(['werewolf', 'seer', 'lycan', 'minion', 'villager', 'villager', 'villager']),
    );
    s = act(s, 'p1', { type: 'NIGHT', target: 'p2' });
    expect(s.inspections).toEqual([
      { by: 'p1', day: 1, target: 'p2', kind: 'wolf', yes: true, role: null },
    ]);
    s = skipDay(night(s, { p0: 'p4' }));
    s = act(s, 'p1', { type: 'NIGHT', target: 'p3' });
    expect(s.inspections.at(-1)).toMatchObject({ day: 2, target: 'p3', kind: 'wolf', yes: false });
  });

  it('แม่มดเห็นคนถูกกัด ใช้ยาชุบได้ครั้งเดียว และยาพิษฆ่าคนอื่นได้', () => {
    let s = skipDay(
      withRoles(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p2' });
    expect(s.phase).toBe('witch');
    expect(game.playerView(s, 'p3').phase).toBe('night');
    expect(game.playerView(s, 'p1').you).toMatchObject({
      prompt: { kind: 'witch', victim: 'p2', canSave: true, canPoison: true },
    });
    s = act(s, 'p1', { type: 'WITCH', save: true, poison: null });
    expect(s.alive).toContain('p2');
    expect(s.potions).toEqual({ heal: false, poison: true });

    s = night(skipDay(s), { p0: 'p3' });
    expect(reject(s, 'p1', { type: 'WITCH', save: true, poison: null })).toBe(
      WerewolfError.NoPotion,
    );
    s = act(s, 'p1', { type: 'WITCH', save: false, poison: 'p0' });
    expect(s.phase).toBe('over');
    expect(s.result?.winner).toBe('village');
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 3, died: ['p0', 'p3'] });
  });

  it('แม่มดไม่มียาเหลือ = ข้ามช่วงแม่มด', () => {
    let s = skipDay(
      withRoles(['werewolf', 'witch', 'villager', 'villager', 'villager', 'villager', 'villager']),
    );
    s = { ...s, potions: { heal: false, poison: false } };
    s = night(s, { p0: 'p2' });
    expect(s.phase).toBe('day');
  });

  it('กามเทพผูกคู่รักคืนแรก คนหนึ่งตาย อีกคนตายตาม', () => {
    let s = skipDay(
      withRoles(['werewolf', 'cupid', 'villager', 'villager', 'villager', 'villager', 'villager']),
    );
    expect(reject(s, 'p1', { type: 'NIGHT', target: 'p2' })).toBe(WerewolfError.WrongPhase);
    s = act(s, 'p1', { type: 'CUPID', a: 'p2', b: 'p3' });
    expect(game.playerView(s, 'p2').you).toMatchObject({ lovers: ['p2', 'p3'] });
    expect(game.playerView(s, 'p4').you).toMatchObject({ lovers: null });
    s = night(s, { p0: 'p2' });
    expect(s.alive).not.toContain('p2');
    expect(s.alive).not.toContain('p3');
    expect(s.events).toContainEqual({ type: 'heartbreak', day: 2, target: 'p3' });
  });

  it('จอมเวทสาปใบ้: วันรุ่งขึ้นคนนั้นห้ามพูดแต่ยังโหวตได้ แล้วหายตอนกลางคืน', () => {
    let s = skipDay(
      withRoles(['werewolf', 'spellcaster', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p1: 'p2' });
    expect(s.silenced).toBe('p2');
    expect(s.events.at(-1)).toEqual({ type: 'silenced', day: 2, target: 'p2' });
    expect(game.playerView(s, 'p3').silenced).toBe('p2');
    s = act(s, HOST, { type: 'START_VOTE' });
    expect(game.playerView(s, 'p3').vote?.eligible).toBe(6);
    s = act(s, 'p2', { type: 'VOTE', target: null });
    s = voteAll(s);
    expect(s.phase).toBe('night');
    expect(s.silenced).toBeNull();
  });

  it('นายพราน (huntress) ยิงได้ครั้งเดียวทั้งเกม บอดีการ์ดกันได้ ยิงแล้วกลับไปกดแบบชาวบ้าน', () => {
    let s = skipDay(
      withRoles(['werewolf', 'huntress', 'doctor', 'villager', 'villager', 'villager', 'villager']),
    );
    expect(game.playerView(s, 'p1').you).toMatchObject({ prompt: { action: 'snipe' } });
    s = night(s, { p1: 'p3', p2: 'p3' });
    expect(s.alive).toContain('p3');
    expect(s.huntressUsed).toBe(true);
    s = skipDay(s);
    expect(game.playerView(s, 'p1').you).toMatchObject({ prompt: { action: 'dream' } });
    s = night(s, { p1: 'p4' });
    expect(s.alive).toContain('p4');
  });

  it('นายพราน (huntress)ยิงหมาป่าตัวสุดท้าย = ชาวบ้านชนะ', () => {
    let s = skipDay(withRoles(['werewolf', 'huntress', 'villager', 'villager', 'villager']));
    s = night(s, { p1: 'p0' });
    expect(s.result).toMatchObject({ winner: 'village' });
    expect(game.playerView(s, 'p2').players[0]?.cause).toBe('night');
  });
});

describe('โหวตเสนอชื่อ → แก้ตัว → โหวตยืนยัน', () => {
  it('เฉพาะ host เริ่มโหวตได้ และหมดเวลาคุยแล้วเข้าโหวตเอง', () => {
    const s = withRoles(VILLAGE6);
    expect(reject(s, 'p1', { type: 'START_VOTE' })).toBe(WerewolfError.NotHost);
    expect(expire(s).phase).toBe('voting');
  });

  it('เสียงงดนับเป็นฝ่ายไม่เสนอใคร: A 1 เสียง งด 5 = ไม่มีใครขึ้นแท่น', () => {
    const s = voteAll(withRoles(VILLAGE6), { p0: 'p1' });
    expect(s.phase).toBe('night');
    expect(s.trial).toBeNull();
    expect(s.events.at(-1)).toEqual({ type: 'nominated', day: 1, target: null });
  });

  it('ไม่โหวตจนหมดเวลา = นับเป็นงดออกเสียง', () => {
    let s = act(withRoles(VILLAGE6), HOST, { type: 'START_VOTE' });
    s = act(s, 'p0', { type: 'VOTE', target: 'p1' });
    s = act(s, 'p2', { type: 'VOTE', target: 'p1' });
    s = expire(s);
    expect(s.phase).toBe('night');
    expect(s.voteRounds[0]?.ballots).toMatchObject({ p3: null, p4: null, p5: null });
  });

  it('คะแนนชนะเสียงงด → ขึ้นแท่นแก้ตัว → host ข้ามไปโหวตยืนยัน → เกินครึ่ง = ประหาร', () => {
    let s = voteAll(withRoles(VILLAGE6), { p0: 'p1', p2: 'p1', p3: 'p1', p4: 'p5' });
    expect(s.phase).toBe('defense');
    expect(s.trial?.target).toBe('p1');
    expect(s.events.at(-1)).toEqual({ type: 'nominated', day: 1, target: 'p1' });
    expect(game.playerView(s, 'p2').trial).toMatchObject({ target: 'p1', eligible: 5 });
    s = act(s, HOST, { type: 'START_VOTE' });
    expect(s.phase).toBe('trial');
    expect(reject(s, 'p1', { type: 'TRIAL', kill: false })).toBe(WerewolfError.OnTrial);
    s = trialAll(s, { p0: true, p2: true, p3: true, p4: false, p5: false });
    expect(s.alive).not.toContain('p1');
    expect(s.phase).toBe('night');
    expect(s.events.at(-1)).toEqual({ type: 'lynch', day: 1, target: 'p1', yes: 3, total: 5 });
    expect(s.lastTrial?.ballots).toMatchObject({ p0: true, p4: false });
  });

  it('หมดเวลาแก้ตัวแล้วเข้าโหวตยืนยันเอง', () => {
    const s = voteAll(withRoles(VILLAGE6), { p0: 'p1', p2: 'p1', p3: 'p1', p4: 'p1' });
    expect(s.phase).toBe('defense');
    expect(expire(s).phase).toBe('trial');
  });

  it('โหวตยืนยันไม่เกินครึ่ง (ไม่โหวต = ไม่ประหาร) → รอด เข้ากลางคืน', () => {
    let s = voteAll(withRoles(VILLAGE6), { p0: 'p1', p2: 'p1', p3: 'p1', p4: 'p1' });
    s = act(s, HOST, { type: 'START_VOTE' });
    s = act(s, 'p0', { type: 'TRIAL', kill: true });
    s = act(s, 'p2', { type: 'TRIAL', kill: true });
    s = expire(s);
    expect(s.alive).toContain('p1');
    expect(s.phase).toBe('night');
    expect(s.events.at(-1)).toEqual({ type: 'spared', day: 1, target: 'p1', yes: 2, total: 5 });
  });

  it('เสมอ → โหวตใหม่เฉพาะคนที่เสมอ เสมออีก = ไม่มีใครขึ้นแท่น', () => {
    let s = voteAll(withRoles(VILLAGE6), {
      p0: 'p1',
      p1: 'p2',
      p2: 'p1',
      p3: 'p2',
      p4: 'p1',
      p5: 'p2',
    });
    expect(s.phase).toBe('voting');
    expect(s.voting?.candidates).toEqual(['p1', 'p2']);
    expect(reject(s, 'p0', { type: 'VOTE', target: 'p3' })).toBe(WerewolfError.NotACandidate);
    s = voteAll(s, { p0: 'p1', p1: 'p2', p2: 'p1', p3: 'p2', p4: 'p1', p5: 'p2' });
    expect(s.phase).toBe('night');
    expect(s.alive).toHaveLength(6);
  });

  it('ห้ามโหวตตัวเอง ห้ามโหวตซ้ำ และคนตายทำอะไรไม่ได้', () => {
    let s = act(withRoles(VILLAGE6), HOST, { type: 'START_VOTE' });
    expect(reject(s, 'p1', { type: 'VOTE', target: 'p1' })).toBe(WerewolfError.CannotVoteSelf);
    s = act(s, 'p1', { type: 'VOTE', target: 'p2' });
    expect(reject(s, 'p1', { type: 'VOTE', target: 'p3' })).toBe(WerewolfError.AlreadyVoted);
    s = lynch(withRoles(VILLAGE6), 'p1');
    expect(reject(s, 'p1', { type: 'NIGHT', target: null })).toBe(WerewolfError.Dead);
  });

  it('หมาป่าตายหมด = ชาวบ้านชนะ (รวมคนที่ตายแล้ว)', () => {
    const s = lynch(withRoles(VILLAGE6), 'p0');
    expect(s.phase).toBe('over');
    expect(s.result).toMatchObject({ winner: 'village', reason: 'wolves-dead' });
    expect(s.result?.winners).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(s.scores.p5).toBe(1);
    expect(s.scores.p0).toBe(0);
  });

  it('หมาป่าเท่ากับคนที่เหลือ = หมาป่าชนะ (คนทรยศชนะด้วย)', () => {
    let s = skipDay(
      withRoles(['werewolf', 'werewolf', 'minion', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p3', p1: 'p3' });
    s = lynch(s, 'p4');
    expect(s.phase).toBe('over');
    expect(s.result).toMatchObject({ winner: 'wolves', winners: ['p0', 'p1', 'p2'] });
  });

  it('เจ้าชายถูกประหารครั้งแรกรอด เปิดตัวให้ทุกคนเห็น', () => {
    let s = lynch(
      withRoles(['werewolf', 'prince', 'villager', 'villager', 'villager', 'villager']),
      'p1',
    );
    expect(s.alive).toContain('p1');
    expect(s.events.at(-1)).toEqual({ type: 'prince', day: 1, target: 'p1' });
    expect(game.playerView(s, 'p3').players[1]?.role).toBe('prince');
    s = lynch(night(s), 'p1');
    expect(s.alive).not.toContain('p1');
  });

  it('ตัวตลกถูกประหาร = ชนะคนเดียว', () => {
    const s = lynch(
      withRoles(['werewolf', 'tanner', 'villager', 'villager', 'villager', 'villager']),
      'p1',
    );
    expect(s.result).toMatchObject({ winner: 'tanner', winners: ['p1'], reason: 'tanner-lynched' });
  });

  it('นักล่าตายแล้วยิงก่อนไปต่อ ยิงหมาป่าตัวสุดท้าย = ชาวบ้านชนะ', () => {
    let s = night(
      skipDay(withRoles(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager'])),
      { p0: 'p1' },
    );
    expect(s.phase).toBe('hunter');
    expect(game.playerView(s, 'p3').hunter).toBe('p1');
    expect(reject(s, 'p2', { type: 'SHOOT', target: 'p0' })).toBe(WerewolfError.NotHunter);
    s = act(s, 'p1', { type: 'SHOOT', target: 'p0' });
    expect(s.result).toMatchObject({ winner: 'village' });
  });

  it('นักล่าหมดเวลา = ไม่ยิง แล้วเข้ากลางวัน', () => {
    let s = night(
      skipDay(withRoles(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager'])),
      { p0: 'p1' },
    );
    s = expire(s);
    expect(s.phase).toBe('day');
    expect(s.events.at(-1)).toEqual({ type: 'shot', day: 2, by: 'p1', target: null });
  });
});

describe('ผู้เล่นออกและเกมใหม่', () => {
  it('หมาป่าตัวสุดท้ายออก = ชาวบ้านชนะ', () => {
    const s = game.onPlayerLeave?.(
      withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager']),
      'p0',
      T0,
    );
    expect(s?.result).toMatchObject({ winner: 'village' });
  });

  it('คนออกตอนกลางคืน ไม่ต้องรอคนนั้นกด', () => {
    let s = skipDay(withRoles(VILLAGE6));
    for (const p of ['p0', 'p1', 'p2', 'p3', 'p4']) s = act(s, p, { type: 'NIGHT', target: null });
    s = game.onPlayerLeave?.(s, 'p5', T0) ?? s;
    expect(s.phase).toBe('day');
  });

  it('คนบนแท่นออกจากห้อง = จบการพิจารณา เข้ากลางคืน', () => {
    const s = voteAll(withRoles(VILLAGE6), { p0: 'p1', p2: 'p1', p3: 'p1', p4: 'p1' });
    const left = game.onPlayerLeave?.(s, 'p1', T0);
    expect(left?.phase).toBe('night');
    expect(left?.trial).toBeNull();
  });

  it('host เริ่มเกมใหม่: แจกใหม่ เริ่มกลางวัน คะแนนเดิมอยู่', () => {
    const over = lynch(withRoles(VILLAGE6), 'p0');
    expect(reject(over, 'p1', { type: 'NEXT_ROUND' })).toBe(WerewolfError.NotHost);
    const next = act(over, HOST, { type: 'NEXT_ROUND' });
    expect(next.phase).toBe('day');
    expect(next.round).toBe(2);
    expect(next.scores).toEqual(over.scores);
    expect(next.events).toEqual([]);
  });
});

describe('ผู้ดำเนินเกม', () => {
  const ROOM = ['host', 'a', 'b', 'c', 'd', 'e', 'f'];
  const start = (moderator?: string) => {
    const r = startGame(
      game,
      ROOM,
      { ...game.defaultOptions, ...(moderator && { moderator }) },
      createRng(5),
      T0,
      'host',
    );
    if (!r.ok) throw new Error(r.error);
    return r.value;
  };

  it('ไม่ตั้ง = ไม่มีผู้ดำเนินเกม ทุกคนรวม host ได้ไพ่', () => {
    const s = start();
    expect(s.players).toEqual(ROOM);
    expect(s.moderator).toBeNull();
  });

  it('host เลือกผู้เล่นอีกคนเป็นผู้ดำเนินเกม: คนนั้นไม่ได้ไพ่ เห็นทุกบทบาท และสั่งเริ่มโหวตได้', () => {
    const s = start('c');
    expect(s.players).not.toContain('c');
    expect(s.players).toContain('host');
    const view = game.playerView(s, 'c');
    expect(view.you.role).toBe('moderator');
    expect(view.players.every((p) => p.role !== null)).toBe(true);
    const ctx = { hostId: 'host' };
    expect(game.validate(s, { type: 'START_VOTE' }, 'c', ctx)).toBeNull();
    expect(game.validate(s, { type: 'START_VOTE' }, 'a', ctx)).toBe(WerewolfError.NotHost);
    expect(game.validate(s, { type: 'VOTE', target: 'a' }, 'c', ctx)).toBe(
      WerewolfError.NotAPlayer,
    );
  });

  it('คนที่ถูกเลือกออกจากห้องไปก่อนเริ่ม = host ดำเนินเกมแทน', () => {
    const s = start('zz');
    expect(s.moderator).toBe('host');
    expect(s.players).not.toContain('host');
  });
});

describe('บทบาทเพิ่มเติม (ตารางแต้ม 2026-11-26)', () => {
  const promptOf = (s: WerewolfState, p: string) => {
    const you = game.playerView(s, p).you;
    return 'prompt' in you ? you.prompt : null;
  };
  const roleSeen = (s: WerewolfState, viewer: string, p: string) =>
    game.playerView(s, viewer).players.find((x) => x.id === p)?.role ?? null;

  it('ญาณทิพย์ เทพผู้รู้แจ้ง และนางปีศาจ ได้ผลการส่องของตัวเอง — ผู้หยั่งรู้ส่องนางปีศาจเห็นเป็นคน', () => {
    let s = skipDay(
      withRoles(['werewolf', 'aura', 'mystic', 'sorcerer', 'seer', 'villager', 'villager']),
    );
    s = act(s, 'p1', { type: 'NIGHT', target: 'p5' });
    s = act(s, 'p2', { type: 'NIGHT', target: 'p0' });
    s = act(s, 'p3', { type: 'NIGHT', target: 'p4' });
    s = act(s, 'p4', { type: 'NIGHT', target: 'p3' });
    const mine = (p: string) => game.playerView(s, p).you;
    expect(mine('p1')).toMatchObject({ inspections: [{ kind: 'special', yes: false }] });
    expect(mine('p2')).toMatchObject({ inspections: [{ kind: 'role', role: 'werewolf' }] });
    expect(mine('p3')).toMatchObject({ inspections: [{ kind: 'seer', yes: true }] });
    expect(mine('p4')).toMatchObject({ inspections: [{ kind: 'wolf', yes: false }] });
    // หมาป่าไม่รู้จักนางปีศาจ
    expect(roleSeen(s, 'p0', 'p3')).toBeNull();
  });

  it('ศิษย์ผู้หยั่งรู้ส่องได้เมื่อผู้หยั่งรู้ตายแล้ว', () => {
    let s = skipDay(
      withRoles(['werewolf', 'seer', 'apprentice', 'villager', 'villager', 'villager']),
    );
    expect(promptOf(s, 'p2')).toMatchObject({ action: 'dream' });
    s = skipDay(night(s, { p0: 'p1' }));
    expect(promptOf(s, 'p2')).toMatchObject({ action: 'inspect' });
    s = act(s, 'p2', { type: 'NIGHT', target: 'p0' });
    expect(s.inspections.at(-1)).toMatchObject({ by: 'p2', kind: 'wolf', yes: true });
  });

  it('นายกเทศมนตรีโหวตนับ 2 เสียง ทั้งเสนอชื่อและโหวตยืนยัน', () => {
    const s = act(
      withRoles(['werewolf', 'mayor', 'villager', 'villager', 'villager', 'villager']),
      HOST,
      { type: 'START_VOTE' },
    );
    expect(game.playerView(s, 'p2').vote?.eligible).toBe(7);
    // นายก + 2 คน = 4 เสียง ชนะเสียงงด 3
    const voted = voteAll(s, { p1: 'p0', p2: 'p0', p3: 'p0' });
    expect(voted.phase).toBe('defense');
    // ยืนยัน: นายก + 1 คน = 3 จาก 6 ไม่เกินครึ่ง · นายก + 2 คน = 4 จาก 6 ประหาร
    expect(
      trialAll(voted, { p1: true, p2: true, p3: false, p4: false, p5: false }).alive,
    ).toContain('p0');
    const done = trialAll(voted, { p1: true, p2: true, p3: true, p4: false, p5: false });
    expect(done.events).toContainEqual({ type: 'lynch', day: 1, target: 'p0', yes: 4, total: 6 });
  });

  it('ภราดรแห่งเมสันรู้จักกันเอง', () => {
    const s = withRoles(['werewolf', 'mason', 'mason', 'villager', 'villager']);
    expect(roleSeen(s, 'p1', 'p2')).toBe('mason');
    expect(roleSeen(s, 'p3', 'p2')).toBeNull();
  });

  it('นักบวชอวยพรได้ครั้งเดียว คนที่ได้พรรอดการกัดครั้งแรก', () => {
    let s = skipDay(
      withRoles(['werewolf', 'priest', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p2', p1: 'p2' });
    expect(s.alive).toContain('p2');
    expect(s.blessed).toBeNull();
    expect(s.priestUsed).toBe(true);
    s = skipDay(s);
    expect(promptOf(s, 'p1')).toMatchObject({ action: 'dream' });
    s = night(s, { p0: 'p2' });
    expect(s.alive).not.toContain('p2');
  });

  it('พรของนักบวชกันการประหารได้', () => {
    let s = skipDay(
      withRoles(['werewolf', 'priest', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p1: 'p3' });
    expect(s.blessed).toBe('p3');
    s = lynch(s, 'p3');
    expect(s.alive).toContain('p3');
    expect(s.events).toContainEqual({ type: 'blessed', day: 2, target: 'p3' });
  });

  it('หนุ่มถึกโดนกัดแล้วอยู่ต่อได้ 1 วัน ตายเช้าวันถัดไป', () => {
    let s = skipDay(
      withRoles(['werewolf', 'toughguy', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p1' });
    expect(s.alive).toContain('p1');
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 2, died: [] });
    s = night(skipDay(s));
    expect(s.alive).not.toContain('p1');
  });

  it('กัดผู้ป่วยติดเชื้อตาย = คืนถัดไปหมาป่ากัดไม่ได้', () => {
    let s = skipDay(
      withRoles([
        'werewolf',
        'diseased',
        'villager',
        'villager',
        'villager',
        'villager',
        'villager',
      ]),
    );
    s = night(s, { p0: 'p1' });
    expect(s.alive).not.toContain('p1');
    s = skipDay(s);
    expect(promptOf(s, 'p0')).toMatchObject({ action: 'dream' });
    s = night(s, { p0: 'p2' });
    expect(s.alive).toContain('p2');
    expect(s.wolvesSick).toBe(false);
  });

  it('ผู้ต้องคำสาปโดนกัดแล้วกลายเป็นหมาป่า', () => {
    let s = skipDay(
      withRoles(['werewolf', 'cursed', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p0: 'p1' });
    expect(s.alive).toContain('p1');
    expect(s.roles.p1).toBe('werewolf');
    expect(roleSeen(s, 'p0', 'p1')).toBe('werewolf');
  });

  it('ลูกหมาป่าตาย = คืนถัดไปฝูงกัดได้ 2 คน', () => {
    let s = withRoles([
      'werewolf',
      'werewolf',
      'wolfcub',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);
    s = lynch(s, 'p2');
    expect(s.cubRage).toBe(true);
    s = night(s, { p0: 'p3', p1: 'p4' });
    expect(s.alive).not.toContain('p3');
    expect(s.alive).not.toContain('p4');
    expect(s.cubRage).toBe(false);
  });

  it('แม่หมอไล่คนออก 1 วัน: โหวตไม่ได้ ขึ้นแท่นไม่ได้', () => {
    let s = skipDay(
      withRoles(['werewolf', 'oldhag', 'villager', 'villager', 'villager', 'villager']),
    );
    s = night(s, { p1: 'p2' });
    expect(s.banished).toBe('p2');
    s = act(s, HOST, { type: 'START_VOTE' });
    expect(s.voting?.candidates).not.toContain('p2');
    expect(reject(s, 'p2', { type: 'VOTE', target: 'p0' })).toBe(WerewolfError.Banished);
    expect(reject(s, 'p3', { type: 'VOTE', target: 'p2' })).toBe(WerewolfError.NotACandidate);
    s = voteAll(s);
    expect(s.banished).toBeNull();
  });

  it('ผู้เผยตัวตน: ชี้ถูก = หมาป่าตาย ชี้ผิด = ตัวเองตาย', () => {
    const base = skipDay(
      withRoles([
        'werewolf',
        'werewolf',
        'revealer',
        'villager',
        'villager',
        'villager',
        'villager',
        'villager',
      ]),
    );
    const right = night(base, { p2: 'p0' });
    expect(right.alive).not.toContain('p0');
    const wrong = night(base, { p2: 'p3' });
    expect(wrong.alive).not.toContain('p2');
    expect(wrong.alive).toContain('p3');
  });

  it('ผู้รักสันติโหวตได้แค่ไม่ประหาร ไอ้ทึ่มได้แค่ประหาร', () => {
    let s = withRoles(['werewolf', 'pacifist', 'idiot', 'villager', 'villager', 'villager']);
    s = act(voteAll(s, { p1: 'p0', p2: 'p0', p3: 'p0', p4: 'p0' }), HOST, {
      type: 'START_VOTE',
    });
    expect(s.phase).toBe('trial');
    expect(reject(s, 'p1', { type: 'TRIAL', kill: true })).toBe(WerewolfError.Pacifist);
    expect(reject(s, 'p2', { type: 'TRIAL', kill: false })).toBe(WerewolfError.Idiot);
  });
});

describe('ฝูงหมาป่าต้องเลือกตรงกัน', () => {
  const PACK: RoleId[] = [
    'werewolf',
    'werewolf',
    'villager',
    'villager',
    'villager',
    'villager',
    'villager',
  ];

  it('เลือกไม่ตรงกัน = คืนยังไม่จบ หมาป่าเปลี่ยนเป้าได้ พอตรงกันคืนจบทันที', () => {
    let s = skipDay(withRoles(PACK));
    s = night(s, { p0: 'p2', p1: 'p3' });
    expect(s.phase).toBe('night');
    const you = game.playerView(s, 'p1').you;
    expect('prompt' in you && you.prompt).toMatchObject({ acted: true, canChange: true });
    // ชาวบ้านกดซ้ำไม่ได้
    expect(reject(s, 'p4', { type: 'NIGHT', target: 'p5' })).toBe(WerewolfError.AlreadyActed);
    s = act(s, 'p1', { type: 'NIGHT', target: 'p2' });
    expect(s.phase).toBe('day');
    expect(s.alive).not.toContain('p2');
    expect(s.alive).toContain('p3');
  });

  it('ตรงกันแล้วเปลี่ยนไม่ได้ (รอคนอื่นกด)', () => {
    let s = skipDay(withRoles(PACK));
    s = act(s, 'p0', { type: 'NIGHT', target: 'p2' });
    // เพื่อนยังไม่เลือก = ยังเปลี่ยนได้
    s = act(s, 'p0', { type: 'NIGHT', target: 'p3' });
    s = act(s, 'p1', { type: 'NIGHT', target: 'p3' });
    expect(reject(s, 'p0', { type: 'NIGHT', target: 'p4' })).toBe(WerewolfError.AlreadyActed);
    s = night(s);
    expect(s.alive).not.toContain('p3');
  });

  it('หมดเวลาแล้วยังไม่ตรงกัน = คนที่ได้เสียงมากสุด เสมอ = คนบนสุดของรายชื่อ', () => {
    let s = skipDay(withRoles(PACK));
    s = night(s, { p0: 'p3', p1: 'p2' });
    s = expire(s);
    expect(s.phase).toBe('day');
    expect(s.alive).not.toContain('p2');
    expect(s.alive).toContain('p3');
  });
});
