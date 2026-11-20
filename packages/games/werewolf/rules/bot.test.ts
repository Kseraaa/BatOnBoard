import { describe, expect, it } from 'vitest';
import { createRng, dispatchAction, fireDeadline, startGame } from '@batonboard/engine';
import { MAX_PLAYERS, MIN_PLAYERS } from './constants';
import { game, T0 } from './fixtures';
import type { WerewolfState } from './types';

/** บอทเล่นกันเองจนจบ — host กดเริ่มโหวตเมื่อบอททุกตัวไม่มีอะไรทำ */
function playOut(n: number, seed: number) {
  const players = Array.from({ length: n }, (_, i) => `b${i}`);
  const r = startGame(game, players, game.defaultOptions, createRng(seed), T0);
  if (!r.ok) throw new Error(r.error);
  let s: WerewolfState = r.value;
  let now = T0;
  const rng = createRng(seed + 1);
  for (let step = 0; step < 2000 && s.phase !== 'over'; step += 1) {
    now += 100;
    let moved = false;
    for (const p of players) {
      const action = game.bot?.(game.playerView(s, p), rng, now);
      if (!action) continue;
      const res = dispatchAction(game, s, action, p, { hostId: 'b0' }, now, rng);
      if (!res.ok) throw new Error(`${p} ${JSON.stringify(action)} → ${res.error}`);
      s = res.value;
      moved = true;
      break;
    }
    if (moved) continue;
    if (s.phase === 'day') {
      const res = dispatchAction(game, s, { type: 'START_VOTE' }, 'b0', { hostId: 'b0' }, now, rng);
      if (res.ok) s = res.value;
    } else {
      // ไม่มีใครทำอะไรได้ (เช่น บอทที่ตายแล้ว) — ข้ามไปหมดเวลา
      now = Math.max(now, (s.deadline ?? now) + 1);
      s = fireDeadline(game, s, now);
    }
  }
  return s;
}

describe('บอทเล่นกันเองจนจบ', () => {
  it('ทุกขนาดห้อง ไม่มี action ที่ validate ไม่ผ่าน', () => {
    for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
      for (let seed = 1; seed <= 6; seed += 1) {
        const end = playOut(n, seed * 100 + n);
        expect(end.phase).toBe('over');
        expect(end.result?.winners.length).toBeGreaterThan(0);
      }
    }
  });
});
