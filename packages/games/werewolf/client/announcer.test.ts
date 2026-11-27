import { describe, expect, it } from 'vitest';
import { announcementsFor } from './announcer';
import { werewolfMessages } from './messages';

const m = werewolfMessages.th;
const nameOf = (id: string) => id.toUpperCase();

describe('announcementsFor', () => {
  it('คนตายตอนกลางคืนเป็นรอยกรงเล็บเสมอ ไม่บอกสาเหตุ — ไม่มีใครตาย = พระอาทิตย์ขึ้น', () => {
    expect(announcementsFor([{ type: 'dawn', day: 2, died: ['a', 'b'] }], m, nameOf)).toEqual([
      expect.objectContaining({ kind: 'killed', players: ['a', 'b'], caption: m.announce.killed }),
    ]);
    expect(announcementsFor([{ type: 'dawn', day: 2, died: [] }], m, nameOf)).toEqual([
      expect.objectContaining({ kind: 'safe', players: [] }),
    ]);
  });

  it('ขึ้นแท่น ประหาร รอด และไม่มีใครขึ้นแท่น ได้ประกาศของตัวเอง', () => {
    const kinds = announcementsFor(
      [
        { type: 'nominated', day: 1, target: 'a' },
        { type: 'lynch', day: 1, target: 'a', yes: 3, total: 4 },
        { type: 'nominated', day: 2, target: null },
        { type: 'spared', day: 3, target: 'b', yes: 1, total: 4 },
      ],
      m,
      nameOf,
    ).map((a) => a.kind);
    expect(kinds).toEqual(['nominated', 'lynched', 'no-nominee', 'spared']);
  });

  it('นักล่าไม่ยิง และคนออกจากห้อง ไม่ต้องประกาศ', () => {
    expect(
      announcementsFor(
        [
          { type: 'shot', day: 1, by: 'h', target: null },
          { type: 'left', day: 1, target: 'x' },
        ],
        m,
        nameOf,
      ),
    ).toEqual([]);
    expect(
      announcementsFor([{ type: 'shot', day: 1, by: 'h', target: 'a' }], m, nameOf)[0]?.caption,
    ).toBe(m.announce.shot('H'));
  });
});
