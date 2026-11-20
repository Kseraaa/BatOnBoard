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
        case 'night':
          return prompt.acted ? null : { type: 'NIGHT', target: pick(prompt.targets) };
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

    const vote = view.vote;
    if (view.phase === 'voting' && vote && you.alive && !vote.iVoted) {
      const alive = new Set(view.players.filter((p) => p.alive).map((p) => p.id));
      const targets = vote.candidates.filter((c) => c !== view.me && alive.has(c));
      return { type: 'VOTE', target: pick(targets) };
    }
    return null;
  };
}
