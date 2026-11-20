import type { PlayerId } from '@batonboard/engine';
import type { GameEvent, VoteRound, WerewolfView } from '../rules/types';

/** ตัวช่วยของหน้าจอ — แค่เพื่อ UX server ตัดสินจริงเสมอ */

export const aliveIds = (v: WerewolfView) => v.players.filter((p) => p.alive).map((p) => p.id);

/**
 * ข่าวล่าสุด: กลางวัน/โหวต = เหตุการณ์ตั้งแต่เช้าวันนี้
 * กลางคืน = เหตุการณ์ตอนกลางวันของเมื่อวาน (ประหาร ยิง ตรอมใจ)
 */
export function latestNews(v: WerewolfView): GameEvent[] {
  if (v.phase === 'night') return v.events.filter((e) => e.day === v.day - 1 && e.type !== 'dawn');
  if (v.phase === 'over') {
    const last = v.events.at(-1);
    return last ? v.events.filter((e) => e.day === last.day) : [];
  }
  return v.events.filter((e) => e.day === v.day);
}

/** คะแนนของรอบโหวตที่ปิดแล้ว เรียงจากมากไปน้อย */
export function tally(round: VoteRound): { id: PlayerId; votes: number }[] {
  const counts = new Map(round.candidates.map((c) => [c, 0]));
  for (const target of Object.values(round.ballots)) {
    if (target != null && counts.has(target)) counts.set(target, (counts.get(target) ?? 0) + 1);
  }
  return [...counts].map(([id, votes]) => ({ id, votes })).sort((a, b) => b.votes - a.votes);
}

/** ตารางคะแนนรวม เรียงจากมากไปน้อย คะแนนเท่ากันได้อันดับเดียวกัน */
export function standings(v: WerewolfView): { id: PlayerId; score: number; rank: number }[] {
  const rows = v.players
    .map(({ id }) => ({ id, score: v.scores[id] ?? 0 }))
    .sort((a, b) => b.score - a.score);
  return rows.map((r) => ({ ...r, rank: rows.findIndex((x) => x.score === r.score) + 1 }));
}

export function champions(v: WerewolfView): PlayerId[] {
  const rows = standings(v);
  const top = rows[0]?.score ?? 0;
  return top > 0 ? rows.filter((r) => r.score === top).map((r) => r.id) : [];
}

/** ระดับความได้เปรียบจากแต้มสมดุล */
export function balanceTone(points: number): 'village' | 'wolves' | 'even' {
  if (points > 2) return 'village';
  if (points < -2) return 'wolves';
  return 'even';
}
