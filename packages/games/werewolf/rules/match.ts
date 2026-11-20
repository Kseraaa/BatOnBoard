import type { WerewolfState } from './types';

/** จบเกมสุดท้ายของแมตช์ (ตั้งจำนวนเกมไว้และเล่นครบแล้ว) */
export function isMatchOver(state: Pick<WerewolfState, 'phase' | 'round' | 'rounds'>): boolean {
  return state.phase === 'over' && state.rounds !== null && state.round >= state.rounds;
}
