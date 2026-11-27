import { describe, expect, it } from 'vitest';
import type { PlayerId } from '@batonboard/engine';
import { act, game, night, skipDay, withRoles } from './fixtures';
import type { RoleId } from './roles';
import type { WerewolfState } from './types';

/** บทบาทที่ viewer เห็นของแต่ละคน */
const seen = (s: WerewolfState, viewer: PlayerId) =>
  Object.fromEntries(game.playerView(s, viewer).players.map((p) => [p.id, p.role]));

const ROLES: RoleId[] = [
  'werewolf',
  'werewolf',
  'minion',
  'seer',
  'doctor',
  'cupid',
  'villager',
  'lycan',
];

describe('playerView ไม่ปล่อยข้อมูลลับ', () => {
  it('ชาวบ้านเห็นแค่บทบาทตัวเอง', () => {
    const s = withRoles(ROLES);
    const roles = seen(s, 'p6');
    expect(roles).toEqual({
      p0: null,
      p1: null,
      p2: null,
      p3: null,
      p4: null,
      p5: null,
      p6: 'villager',
      p7: null,
    });
    const view = game.playerView(s, 'p6');
    expect(view.reveal).toBeNull();
    expect(view.you).toMatchObject({ pack: null, inspections: [], potions: null, lovers: null });
  });

  it('หมาป่ารู้จักกันเอง แต่ไม่รู้ว่าใครเป็นคนทรยศ — คนทรยศรู้ว่าใครเป็นหมาป่า', () => {
    const s = withRoles(ROLES);
    expect(seen(s, 'p0')).toMatchObject({ p0: 'werewolf', p1: 'werewolf', p2: null });
    expect(seen(s, 'p2')).toMatchObject({ p0: 'werewolf', p1: 'werewolf', p2: 'minion', p3: null });
  });

  it('หมาป่าเห็นว่าเพื่อนกัดใคร คนอื่นไม่เห็นว่าใครกดอะไร', () => {
    const s = act(skipDay(withRoles(ROLES)), 'p0', { type: 'NIGHT', target: 'p6' });
    expect(game.playerView(s, 'p1').you).toMatchObject({
      pack: [
        { id: 'p0', acted: true, target: 'p6' },
        { id: 'p1', acted: false, target: null },
      ],
    });
    const villager = JSON.stringify(game.playerView(s, 'p6'));
    expect(villager).not.toContain('"target":"p6"');
    expect(game.playerView(s, 'p6').nightProgress).toEqual({ acted: 1, total: 8 });
  });

  it('ผลการส่องเห็นเฉพาะผู้หยั่งรู้', () => {
    const s = act(skipDay(withRoles(ROLES)), 'p3', { type: 'NIGHT', target: 'p0' });
    expect(game.playerView(s, 'p3').you).toMatchObject({
      inspections: [{ target: 'p0', kind: 'wolf', yes: true }],
    });
    for (const p of ['p0', 'p2', 'p6']) {
      expect(JSON.stringify(game.playerView(s, p))).not.toContain('"yes":');
    }
  });

  it('ไม่เปิดบทบาทคนตายจนจบเกม — คนที่ตายแล้วก็ไม่เห็นบทบาทคนอื่น', () => {
    let s = act(skipDay(withRoles(ROLES)), 'p5', { type: 'CUPID', a: 'p6', b: 'p7' });
    s = night(s, { p0: 'p3', p1: 'p3' });
    expect(s.alive).not.toContain('p3');
    expect(seen(s, 'p6').p3).toBeNull();
    expect(seen(s, 'p3')).toEqual({
      p0: null,
      p1: null,
      p2: null,
      p3: 'seer',
      p4: null,
      p5: null,
      p6: null,
      p7: null,
    });
    expect(game.playerView(s, 'p6').players[3]?.cause).toBe('night');
  });

  it('โหวตยืนยันเป็นความลับจนปิดรอบ — view เห็นแค่ว่าใครโหวตแล้ว', () => {
    let s = act(withRoles(ROLES), 'p0', { type: 'START_VOTE' });
    for (const p of ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6']) {
      s = act(s, p, { type: 'VOTE', target: 'p7' });
    }
    s = act(s, 'p7', { type: 'VOTE', target: null });
    s = act(s, 'p0', { type: 'START_VOTE' });
    s = act(s, 'p1', { type: 'TRIAL', kill: false });
    const view = game.playerView(s, 'p2');
    expect(view.trial).toMatchObject({ target: 'p7', voted: ['p1'], iVoted: false });
    expect(JSON.stringify(view)).not.toContain('"ballots":{"p1"');
  });

  it('view ไม่มี state ลับ (คนที่ถูกกัด, ยา, ผลส่อง) ของคนอื่น', () => {
    const s = withRoles(ROLES);
    const view = JSON.stringify(game.playerView(s, 'p6'));
    for (const key of ['"victim"', '"acts"', '"lastProtected":"', '"roles"']) {
      expect(view).not.toContain(key);
    }
  });
});
