/**
 * บอททดสอบ — เล่นจาก view ของตัวเองเท่านั้น ไม่ได้เล่นเก่ง แค่ทำให้เกมเดินครบทุกช่วง:
 * กลางคืนกดเป้าสุ่มจากที่เลือกได้, แม่มดใช้ยาบ้าง, นายพรานยิงสุ่ม, โหวตสุ่ม
 * ไม่เป็น host จึงไม่กดเริ่มโหวตหรือเกมใหม่
 */
import type { Rng } from '@batonboard/engine';
import type { WerewolfAction, WerewolfView } from './types';

export function createWerewolfBot() {
  return function bot(view: WerewolfView, rng: Rng): WerewolfAction | null {
    const you = view.you;
    if (you.role === 'spectator' || you.role === 'moderator') return null;
    const pick = <T>(items: readonly T[]): T | null =>
      items.length === 0 ? null : (items[rng.int(items.length)] ?? null);

    const prompt = you.prompt;
    if (prompt) {
      switch (prompt.kind) {
        case 'night': {
          if (!prompt.acted) return { type: 'NIGHT', target: pick(prompt.targets) };
          if (!prompt.canChange) return null;
          // ฝูงเลือกไม่ตรงกัน: บอทตามเป้าของตัวแรกในฝูงที่กดแล้ว (ตัวแรกไม่เปลี่ยน จึงไม่วนไม่จบ)
          const leader = (you.pack ?? []).find((w) => w.acted);
          if (!leader || leader.id === view.me || leader.target === prompt.chosen) return null;
          return { type: 'NIGHT', target: leader.target };
        }
        case 'cupid': {
          if (prompt.chosen) return null;
          const [a, b] = rng.shuffle(prompt.targets);
          return a && b ? { type: 'CUPID', a, b } : null;
        }
        case 'witch':
          return {
            type: 'WITCH',
            save: prompt.canSave && rng.next() < 0.5,
            poison: prompt.canPoison && rng.next() < 0.2 ? pick(prompt.targets) : null,
          };
        case 'hunter':
          return { type: 'SHOOT', target: pick(prompt.targets) };
      }
    }

    if (!you.alive || view.banished === view.me) return null;
    const vote = view.vote;
    if (view.phase === 'voting' && vote && !vote.iVoted) {
      const alive = new Set(view.players.filter((p) => p.alive).map((p) => p.id));
      const targets = vote.candidates.filter((c) => c !== view.me && alive.has(c));
      // งดออกเสียงบ้าง (นับเป็นฝ่ายไม่เสนอใคร)
      return { type: 'VOTE', target: rng.next() < 0.25 ? null : pick(targets) };
    }
    const trial = view.trial;
    if (view.phase === 'trial' && trial && trial.target !== view.me && !trial.iVoted) {
      // ผู้รักสันติต้องไม่ประหาร ไอ้ทึ่มต้องประหาร
      const kill = you.role === 'pacifist' ? false : you.role === 'idiot' || rng.next() < 0.6;
      return { type: 'TRIAL', kill };
    }
    return null;
  };
}
