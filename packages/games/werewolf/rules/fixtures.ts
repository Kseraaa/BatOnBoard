import { createRng, dispatchAction, fireDeadline } from '@batonboard/engine';
import type { PlayerId } from '@batonboard/engine';
import { createWerewolf } from './game';
import { countRoles } from './roles';
import type { RoleId } from './roles';
import type { WerewolfAction, WerewolfOptions, WerewolfState } from './types';

export const game = createWerewolf();
export const HOST = 'p0';
export const T0 = 1_000_000;

export const options = (patch: Partial<WerewolfOptions> = {}): WerewolfOptions => ({
  ...game.defaultOptions,
  ...patch,
});

/** เกมที่ผู้เล่น p0, p1, … ได้บทบาทตามลำดับใน `roles` (ข้ามการสุ่มแจก) */
export function withRoles(roles: RoleId[], patch: Partial<WerewolfOptions> = {}): WerewolfState {
  const players = roles.map((_, i) => `p${i}`);
  const base = game.setup(players, options(patch), createRng(1), T0);
  return {
    ...base,
    roles: Object.fromEntries(players.map((p, i) => [p, roles[i] as RoleId])),
    deck: countRoles(roles),
  };
}

/** ส่ง action ผ่าน validate จริง — ไม่ผ่านให้ throw พร้อมรหัส error */
export function act(
  state: WerewolfState,
  by: PlayerId,
  action: WerewolfAction,
  now = T0 + 1000,
): WerewolfState {
  const r = dispatchAction(game, state, action, by, { hostId: HOST }, now, createRng(7));
  if (!r.ok) throw new Error(`${by} ${action.type}: ${r.error}`);
  return r.value;
}

export function reject(state: WerewolfState, by: PlayerId, action: WerewolfAction): string {
  const r = dispatchAction(game, state, action, by, { hostId: HOST }, T0 + 1000, createRng(7));
  if (r.ok) throw new Error(`expected ${action.type} by ${by} to be rejected`);
  return r.error;
}

/** ทุกคนที่ยังไม่กดตอนกลางคืน กดตาม `targets` (ไม่ระบุ = ข้าม) */
export function night(
  state: WerewolfState,
  targets: Record<PlayerId, PlayerId | null> = {},
): WerewolfState {
  let s = state;
  for (const p of state.alive) {
    if (s.phase !== 'night' || p in s.acts) continue;
    s = act(s, p, { type: 'NIGHT', target: targets[p] ?? null });
  }
  return s;
}

/** ทุกคนที่ยังมีชีวิตโหวตตาม `ballots` (ไม่ระบุ = งดออกเสียง) */
export function voteAll(
  state: WerewolfState,
  ballots: Record<PlayerId, PlayerId | null> = {},
): WerewolfState {
  let s = state.phase === 'day' ? act(state, HOST, { type: 'START_VOTE' }) : state;
  for (const p of state.alive) {
    if (s.phase !== 'voting') break;
    if (p === s.banished || (s.voting && p in s.voting.ballots)) continue;
    s = act(s, p, { type: 'VOTE', target: ballots[p] ?? null });
  }
  return s;
}

/** โหวตยืนยันครบทุกคน (ไม่ระบุ = ประหาร ยกเว้นผู้รักสันติ) — ข้ามช่วงแก้ตัวให้ถ้ายังอยู่ */
export function trialAll(
  state: WerewolfState,
  verdicts: Record<PlayerId, boolean> = {},
): WerewolfState {
  let s = state.phase === 'defense' ? act(state, HOST, { type: 'START_VOTE' }) : state;
  for (const p of state.alive) {
    if (s.phase !== 'trial' || !s.trial) break;
    if (p === s.trial.target || p === s.banished || p in s.trial.ballots) continue;
    s = act(s, p, { type: 'TRIAL', kill: verdicts[p] ?? s.roles[p] !== 'pacifist' });
  }
  return s;
}

/** เสนอชื่อ target ด้วยเสียงทุกคน แล้วโหวตยืนยันประหาร */
export function lynch(state: WerewolfState, target: PlayerId): WerewolfState {
  const ballots = Object.fromEntries(
    state.alive.filter((p) => p !== target).map((p) => [p, target]),
  );
  // คนบนแท่นโหวตคนอื่นไม่ได้นับ (เลือกตัวเองไม่ได้) ให้งดออกเสียง
  return trialAll(voteAll(state, ballots));
}

/** ผ่านกลางวันไปโดยไม่มีใครถูกเสนอชื่อ (ทุกคนงดออกเสียง) */
export const skipDay = (state: WerewolfState) => voteAll(state);

export function expire(state: WerewolfState): WerewolfState {
  return fireDeadline(game, state, (state.deadline ?? T0) + 1);
}
