/** ค่าคงที่ของกติกา — แยกไฟล์ไว้ให้ client import ได้โดยไม่ลาก zod ไปด้วย */
export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 16;

export const DEFAULT_DAY_MS = 3 * 60_000;
export const MIN_DAY_MS = 30_000;
export const MAX_DAY_MS = 15 * 60_000;

export const DEFAULT_NIGHT_MS = 60_000;
export const MIN_NIGHT_MS = 20_000;
export const MAX_NIGHT_MS = 3 * 60_000;

/** เวลาโหวตแต่ละรอบ — ไม่โหวต = งดออกเสียง */
export const VOTE_MS = 60_000;
/** คนที่ขึ้นแท่นแก้ตัว ก่อนโหวตยืนยัน (host/ผู้ดำเนินเกมข้ามได้) */
export const DEFENSE_MS = 45_000;
/** โหวตยืนยันประหาร — ไม่โหวต = ไม่ประหาร */
export const TRIAL_MS = 45_000;
/** แม่มดตัดสินใจหลังรู้ว่าใครถูกกัด */
export const WITCH_MS = 30_000;
/** นายพรานเล็งก่อนตาย */
export const HUNTER_MS = 30_000;

export const MIN_MATCH_ROUNDS = 1;
export const MAX_MATCH_ROUNDS = 20;

/** รหัส error ที่ validate คืน — client แปลเป็นข้อความเอง */
export const WerewolfError = {
  NotAPlayer: 'not-a-player',
  Dead: 'dead',
  WrongPhase: 'wrong-phase',
  AlreadyActed: 'already-acted',
  BadTarget: 'bad-target',
  SameProtect: 'same-protect',
  NoPotion: 'no-potion',
  NotHunter: 'not-hunter',
  NotACandidate: 'not-a-candidate',
  CannotVoteSelf: 'cannot-vote-self',
  AlreadyVoted: 'already-voted',
  NotHost: 'not-host',
  OnTrial: 'on-trial',
  Banished: 'banished',
  Pacifist: 'pacifist',
  Idiot: 'idiot',
  NotEnoughPlayers: 'not-enough-players',
} as const;

export type WerewolfErrorCode = (typeof WerewolfError)[keyof typeof WerewolfError];
