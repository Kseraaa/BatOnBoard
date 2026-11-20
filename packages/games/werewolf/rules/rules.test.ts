import { describe, expect, it } from 'vitest';
import { createRng, startGame } from '@batonboard/engine';
import { act, expire, game, HOST, night, reject, T0, voteAll, withRoles } from './fixtures';
import { WerewolfError } from './constants';

describe('แจกไพ่', () => {
  it('ชุดแนะนำ: แจกครบทุกคน มีหมาป่า และผลซ้ำได้ด้วย seed เดิม', () => {
    const players = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const one = startGame(game, players, game.defaultOptions, createRng(42), T0);
    const two = startGame(game, players, game.defaultOptions, createRng(42), T0);
    if (!one.ok || !two.ok) throw new Error('start failed');
    expect(one.value.roles).toEqual(two.value.roles);
    const roles = Object.values(one.value.roles);
    expect(roles).toHaveLength(7);
    expect(roles.filter((r) => r === 'werewolf')).toHaveLength(2);
    expect(one.value.phase).toBe('night');
    expect(one.value.deadline).toBe(T0 + game.defaultOptions.nightMs);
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
});

describe('กลางคืน', () => {
  it('หมาป่ากัด → เช้ามาคนนั้นตาย บันทึกไม่บอกสาเหตุ', () => {
    let s = withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager']);
    s = night(s, { p0: 'p1' });
    expect(s.phase).toBe('day');
    expect(s.alive).not.toContain('p1');
    expect(s.events).toEqual([{ type: 'dawn', day: 1, died: ['p1'] }]);
    expect(game.playerView(s, 'p2').players.find((p) => p.id === 'p1')?.cause).toBe('night');
  });

  it('คืนจะจบเมื่อทุกคนกดครบ หรือหมดเวลา (ไม่กด = ข้าม)', () => {
    let s = withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager']);
    s = act(s, 'p0', { type: 'NIGHT', target: 'p2' });
    expect(s.phase).toBe('night');
    s = expire(s);
    expect(s.phase).toBe('day');
    expect(s.alive).not.toContain('p2');
  });

  it('หมาป่ากดคนละเป้า: เสียงมากสุด เสมอ = คนที่อยู่ก่อนในลำดับ', () => {
    const roles = [
      'werewolf',
      'werewolf',
      'werewolf',
      'villager',
      'villager',
      'villager',
      'villager',
    ] as const;
    const s1 = night(withRoles([...roles]), { p0: 'p5', p1: 'p5', p2: 'p4' });
    expect(s1.alive).not.toContain('p5');
    const s2 = night(withRoles([...roles]), { p0: 'p5', p1: 'p4' });
    expect(s2.alive).not.toContain('p4');
    expect(s2.alive).toContain('p5');
  });

  it('หมอปกป้องคนที่ถูกกัด = ไม่มีใครตาย และคืนถัดไปปกป้องคนเดิมไม่ได้', () => {
    let s = withRoles(['werewolf', 'doctor', 'villager', 'villager', 'villager', 'villager']);
    s = night(s, { p0: 'p2', p1: 'p2' });
    expect(s.alive).toHaveLength(6);
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 1, died: [] });
    s = voteAll(s);
    expect(s.phase).toBe('night');
    expect(reject(s, 'p1', { type: 'NIGHT', target: 'p2' })).toBe(WerewolfError.SameProtect);
    expect(game.playerView(s, 'p1').you).toMatchObject({ lastProtected: 'p2' });
  });

  it('ผู้หยั่งรู้เห็นผลทันที: ผู้ต้องสาปดูเหมือนหมาป่า คนทรยศดูเหมือนชาวบ้าน', () => {
    let s = withRoles(['werewolf', 'seer', 'lycan', 'minion', 'villager', 'villager', 'villager']);
    s = act(s, 'p1', { type: 'NIGHT', target: 'p2' });
    expect(s.inspections).toEqual([{ day: 1, target: 'p2', wolf: true }]);
    s = night(s, { p0: 'p4' });
    s = voteAll(s);
    s = act(s, 'p1', { type: 'NIGHT', target: 'p3' });
    expect(s.inspections.at(-1)).toEqual({ day: 2, target: 'p3', wolf: false });
  });

  it('แม่มดเห็นคนถูกกัด ใช้ยาชุบได้ครั้งเดียว และยาพิษฆ่าคนอื่นได้', () => {
    let s = withRoles([
      'werewolf',
      'witch',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);
    s = night(s, { p0: 'p2' });
    expect(s.phase).toBe('witch');
    expect(game.playerView(s, 'p3').phase).toBe('night');
    expect(game.playerView(s, 'p1').you).toMatchObject({
      prompt: { kind: 'witch', victim: 'p2', canSave: true, canPoison: true },
    });
    s = act(s, 'p1', { type: 'WITCH', save: true, poison: null });
    expect(s.alive).toContain('p2');
    expect(s.potions).toEqual({ heal: false, poison: true });

    s = night(voteAll(s), { p0: 'p3' });
    expect(reject(s, 'p1', { type: 'WITCH', save: true, poison: null })).toBe(
      WerewolfError.NoPotion,
    );
    s = act(s, 'p1', { type: 'WITCH', save: false, poison: 'p0' });
    expect(s.phase).toBe('over');
    expect(s.result?.winner).toBe('village');
    expect(s.events.at(-1)).toEqual({ type: 'dawn', day: 2, died: ['p0', 'p3'] });
  });

  it('แม่มดไม่มียาเหลือ = ข้ามช่วงแม่มด', () => {
    let s = withRoles([
      'werewolf',
      'witch',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);
    s = { ...s, potions: { heal: false, poison: false } };
    s = night(s, { p0: 'p2' });
    expect(s.phase).toBe('day');
  });

  it('กามเทพผูกคู่รักคืนแรก คนหนึ่งตาย อีกคนตายตาม', () => {
    let s = withRoles([
      'werewolf',
      'cupid',
      'villager',
      'villager',
      'villager',
      'villager',
      'villager',
    ]);
    expect(reject(s, 'p1', { type: 'NIGHT', target: 'p2' })).toBe(WerewolfError.WrongPhase);
    s = act(s, 'p1', { type: 'CUPID', a: 'p2', b: 'p3' });
    expect(game.playerView(s, 'p2').you).toMatchObject({ lovers: ['p2', 'p3'] });
    expect(game.playerView(s, 'p4').you).toMatchObject({ lovers: null });
    s = night(s, { p0: 'p2' });
    expect(s.alive).not.toContain('p2');
    expect(s.alive).not.toContain('p3');
    expect(s.events).toContainEqual({ type: 'heartbreak', day: 1, target: 'p3' });
  });
});

describe('กลางวันและโหวต', () => {
  const five = () =>
    night(withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']));

  it('เฉพาะ host เริ่มโหวตได้ และหมดเวลาคุยแล้วเข้าโหวตเอง', () => {
    const s = five();
    expect(reject(s, 'p1', { type: 'START_VOTE' })).toBe(WerewolfError.NotHost);
    expect(expire(s).phase).toBe('voting');
  });

  it('เสียงมากสุดถูกประหาร → กลางคืนถัดไป', () => {
    let s = voteAll(five(), { p0: 'p1', p1: 'p2', p2: 'p1', p3: 'p1' });
    expect(s.alive).not.toContain('p1');
    expect(s.phase).toBe('night');
    expect(s.day).toBe(2);
    expect(s.events.at(-1)).toEqual({ type: 'lynch', day: 1, target: 'p1' });
    s = night(s);
    expect(s.day).toBe(2);
  });

  it('เสมอ → โหวตใหม่เฉพาะคนที่เสมอ เสมออีก = ไม่ประหารใคร', () => {
    let s = voteAll(five(), { p0: 'p1', p1: 'p2', p2: 'p1', p3: 'p2' });
    expect(s.phase).toBe('voting');
    expect(s.voting?.candidates).toEqual(['p1', 'p2']);
    expect(reject(s, 'p0', { type: 'VOTE', target: 'p3' })).toBe(WerewolfError.NotACandidate);
    s = voteAll(s, { p0: 'p1', p1: 'p2', p2: 'p1', p3: 'p2' });
    expect(s.phase).toBe('night');
    expect(s.alive).toHaveLength(6);
    expect(s.events.at(-1)).toEqual({ type: 'lynch', day: 1, target: null });
  });

  it('ห้ามโหวตตัวเอง ห้ามโหวตซ้ำ และคนตายทำอะไรไม่ได้', () => {
    let s = act(five(), HOST, { type: 'START_VOTE' });
    expect(reject(s, 'p1', { type: 'VOTE', target: 'p1' })).toBe(WerewolfError.CannotVoteSelf);
    s = act(s, 'p1', { type: 'VOTE', target: 'p2' });
    expect(reject(s, 'p1', { type: 'VOTE', target: 'p3' })).toBe(WerewolfError.AlreadyVoted);
    s = voteAll(s, { p0: 'p1', p2: 'p1', p3: 'p1' });
    expect(reject(s, 'p1', { type: 'NIGHT', target: null })).toBe(WerewolfError.Dead);
  });

  it('หมาป่าตายหมด = ชาวบ้านชนะ (รวมคนที่ตายแล้ว)', () => {
    const s = voteAll(five(), { p1: 'p0', p2: 'p0', p3: 'p0' });
    expect(s.phase).toBe('over');
    expect(s.result).toMatchObject({ winner: 'village', reason: 'wolves-dead' });
    expect(s.result?.winners).toEqual(['p1', 'p2', 'p3', 'p4', 'p5']);
    expect(s.scores.p5).toBe(1);
    expect(s.scores.p0).toBe(0);
  });

  it('หมาป่าเท่ากับคนที่เหลือ = หมาป่าชนะ (คนทรยศชนะด้วย)', () => {
    let s = withRoles(['werewolf', 'werewolf', 'minion', 'villager', 'villager', 'villager']);
    s = night(s, { p0: 'p3', p1: 'p3' });
    s = voteAll(s, { p0: 'p4', p1: 'p4', p2: 'p4' });
    expect(s.phase).toBe('over');
    expect(s.result).toMatchObject({ winner: 'wolves', winners: ['p0', 'p1', 'p2'] });
  });

  it('เจ้าชายถูกโหวตครั้งแรกรอด เปิดตัวให้ทุกคนเห็น', () => {
    let s = night(
      withRoles(['werewolf', 'prince', 'villager', 'villager', 'villager', 'villager']),
    );
    s = voteAll(s, { p0: 'p1', p2: 'p1', p3: 'p1' });
    expect(s.alive).toContain('p1');
    expect(s.events.at(-1)).toEqual({ type: 'prince', day: 1, target: 'p1' });
    expect(game.playerView(s, 'p3').players[1]?.role).toBe('prince');
    s = voteAll(night(s), { p0: 'p1', p2: 'p1', p3: 'p1' });
    expect(s.alive).not.toContain('p1');
  });

  it('ตัวตลกถูกประหาร = ชนะคนเดียว', () => {
    const s = voteAll(
      night(withRoles(['werewolf', 'tanner', 'villager', 'villager', 'villager', 'villager'])),
      {
        p0: 'p1',
        p2: 'p1',
      },
    );
    expect(s.result).toMatchObject({ winner: 'tanner', winners: ['p1'], reason: 'tanner-lynched' });
  });

  it('นายพรานตายแล้วยิงก่อนไปต่อ ยิงหมาป่าตัวสุดท้าย = ชาวบ้านชนะ', () => {
    let s = night(
      withRoles(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager']),
      {
        p0: 'p1',
      },
    );
    expect(s.phase).toBe('hunter');
    expect(game.playerView(s, 'p3').hunter).toBe('p1');
    expect(reject(s, 'p2', { type: 'SHOOT', target: 'p0' })).toBe(WerewolfError.NotHunter);
    s = act(s, 'p1', { type: 'SHOOT', target: 'p0' });
    expect(s.result).toMatchObject({ winner: 'village' });
  });

  it('นายพรานหมดเวลา = ไม่ยิง แล้วเข้ากลางวัน', () => {
    let s = night(
      withRoles(['werewolf', 'hunter', 'villager', 'villager', 'villager', 'villager']),
      {
        p0: 'p1',
      },
    );
    s = expire(s);
    expect(s.phase).toBe('day');
    expect(s.events.at(-1)).toEqual({ type: 'shot', day: 1, by: 'p1', target: null });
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
    let s = withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager']);
    for (const p of ['p0', 'p1', 'p2', 'p3', 'p4']) s = act(s, p, { type: 'NIGHT', target: null });
    s = game.onPlayerLeave?.(s, 'p5', T0) ?? s;
    expect(s.phase).toBe('day');
  });

  it('host เริ่มเกมใหม่: แจกใหม่ คะแนนเดิมอยู่', () => {
    const over = voteAll(
      night(withRoles(['werewolf', 'villager', 'villager', 'villager', 'villager', 'villager'])),
      { p1: 'p0', p2: 'p0', p3: 'p0' },
    );
    expect(reject(over, 'p1', { type: 'NEXT_ROUND' })).toBe(WerewolfError.NotHost);
    const next = act(over, HOST, { type: 'NEXT_ROUND' });
    expect(next.phase).toBe('night');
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
    let s = start('c');
    expect(s.players).not.toContain('c');
    expect(s.players).toContain('host');
    const view = game.playerView(s, 'c');
    expect(view.you.role).toBe('moderator');
    expect(view.players.every((p) => p.role !== null)).toBe(true);
    s = night(s);
    expect(s.phase).toBe('day');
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
