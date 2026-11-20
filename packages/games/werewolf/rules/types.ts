import type { PlayerId } from '@batonboard/engine';
import type { NightAction, RoleCounts, RoleId, Team } from './roles';

/**
 * night (ทุกคนกดพร้อมกัน) → witch (เฉพาะเมื่อแม่มดยังมีชีวิตและมียาเหลือ — view แสดงเป็น night)
 * → [hunter] → day (คุยกัน) → voting → [hunter] → night ถัดไป … → over
 */
export type Phase = 'night' | 'witch' | 'hunter' | 'day' | 'voting' | 'over';
/** phase ที่ผู้เล่นเห็น — ช่วงแม่มดดูเหมือนกลางคืน */
export type ViewPhase = Exclude<Phase, 'witch'>;

export interface WerewolfOptions {
  /** กองไพ่ที่ host จัดเอง — ไม่ใส่ = ชุดแนะนำตามจำนวนคน */
  deck?: RoleCounts;
  /** เวลาคุยตอนกลางวัน (ms) */
  dayMs: number;
  /** เวลากลางคืน (ms) — ทุกคนกดครบก่อนก็เช้าเลย */
  nightMs: number;
  /** จำนวนเกมต่อแมตช์ — ไม่ใส่ = ไม่จำกัด */
  rounds?: number;
  /**
   * ผู้ดำเนินเกม (id ผู้เล่นที่ host เลือก) — ไม่ได้ไพ่ ไม่โหวต แต่เห็นทุกบทบาทและสั่งเริ่มโหวต/เกมใหม่ได้
   * ไม่ใส่ = ไม่มีผู้ดำเนินเกม ระบบดำเนินเกมเอง · คนนั้นออกจากห้องไปแล้วตอนเริ่ม = host ดำเนินเกมแทน
   */
  moderator?: string;
}

/** สาเหตุการตาย — ของจริงเก็บใน state ส่วน view เห็นแค่ 'night' สำหรับตายตอนกลางคืน */
export type DeathCause = 'wolves' | 'poison' | 'lynch' | 'shot' | 'heartbreak' | 'left';
export type PublicCause = 'night' | 'lynch' | 'shot' | 'heartbreak' | 'left';

/** เหตุการณ์สาธารณะ เรียงตามเวลา (บันทึกหมู่บ้าน) */
export type GameEvent =
  /** เช้าวันที่ day: คนที่ตายเมื่อคืน (ไม่บอกสาเหตุ) */
  | { type: 'dawn'; day: number; died: PlayerId[] }
  /** ประหาร (target null = ไม่มีใครถูกประหาร) */
  | { type: 'lynch'; day: number; target: PlayerId | null }
  /** เจ้าชายถูกโหวต เปิดตัวแล้วรอด */
  | { type: 'prince'; day: number; target: PlayerId }
  | { type: 'shot'; day: number; by: PlayerId; target: PlayerId | null }
  | { type: 'heartbreak'; day: number; target: PlayerId }
  | { type: 'left'; day: number; target: PlayerId };

export type WinReason =
  | 'wolves-dead' // หมาป่าตายหมด
  | 'wolves-parity' // หมาป่าเท่ากับหรือมากกว่าคนที่เหลือ
  | 'tanner-lynched' // ตัวตลกถูกประหาร ชนะคนเดียว
  | 'not-enough-players';

export interface WerewolfResult {
  winner: Team | null;
  winners: PlayerId[];
  points: number;
  reason: WinReason;
}

export interface VoteRound {
  candidates: PlayerId[];
  /** ผู้โหวต → คนที่เลือก, null = งดออกเสียง/ไม่ได้โหวต */
  ballots: Record<PlayerId, PlayerId | null>;
}

export interface Death {
  day: number;
  cause: DeathCause;
}

export interface WerewolfState {
  phase: Phase;
  /** ผู้เล่นในเกม (รวมคนตาย ไม่รวมคนที่ออกจากห้อง) */
  players: PlayerId[];
  roles: Record<PlayerId, RoleId>;
  alive: PlayerId[];
  deaths: Record<PlayerId, Death>;
  /** ไพ่ที่แจกจริง (สาธารณะ) */
  deck: RoleCounts;
  /** วันที่เท่าไหร่ — คืนที่ n มาก่อนวันที่ n */
  day: number;
  deadline: number | null;
  /** สิ่งที่แต่ละคนกดเมื่อคืน (ลับ) — null = กดข้าม */
  acts: Record<PlayerId, PlayerId | null>;
  /** คนที่หมาป่ากัดเมื่อคืน (ลับ ใช้ตอนแม่มดตัดสินใจ) */
  victim: PlayerId | null;
  lovers: [PlayerId, PlayerId] | null;
  potions: { heal: boolean; poison: boolean };
  /** หมอปกป้องใครเมื่อคืนก่อน (ห้ามซ้ำสองคืนติด) */
  lastProtected: PlayerId | null;
  inspections: { day: number; target: PlayerId; wolf: boolean }[];
  princeRevealed: boolean;
  /** นายพรานที่ต้องยิงก่อนไปต่อ */
  hunters: PlayerId[];
  /** หลังนายพรานยิงจะไป phase ไหน */
  afterHunter: 'day' | 'night';
  voting: { candidates: PlayerId[]; ballots: Record<PlayerId, PlayerId | null> } | null;
  voteRounds: VoteRound[];
  events: GameEvent[];
  result: WerewolfResult | null;
  dayMs: number;
  nightMs: number;
  /** กองที่ host จัด (ใช้ซ้ำตอนเกมใหม่) null = ชุดแนะนำ */
  customDeck: RoleCounts | null;
  scores: Record<PlayerId, number>;
  round: number;
  rounds: number | null;
  moderator: PlayerId | null;
}

export type WerewolfAction =
  /** กลางคืน: เป้าของพลัง (กัด/ส่อง/ปกป้อง) หรือคนที่สงสัยสำหรับบทบาทที่ไม่มีพลัง null = ข้าม */
  | { type: 'NIGHT'; target: PlayerId | null }
  /** กามเทพคืนแรก: ผูกคู่รัก */
  | { type: 'CUPID'; a: PlayerId; b: PlayerId }
  | { type: 'WITCH'; save: boolean; poison: PlayerId | null }
  | { type: 'SHOOT'; target: PlayerId | null }
  | { type: 'START_VOTE' }
  /** null = ไม่ประหารใคร (งดออกเสียง) */
  | { type: 'VOTE'; target: PlayerId | null }
  | { type: 'NEXT_ROUND' };

/** สิ่งที่ผู้เล่นคนนี้ต้องทำตอนนี้ */
export type Prompt =
  | {
      kind: 'night';
      action: NightAction;
      targets: PlayerId[];
      acted: boolean;
      /** สิ่งที่กดไป (null = ข้าม) */
      chosen: PlayerId | null;
    }
  | { kind: 'cupid'; targets: PlayerId[]; chosen: [PlayerId, PlayerId] | null }
  | {
      kind: 'witch';
      /** คนที่ถูกกัด (null = คืนนี้ไม่มีใครถูกกัด) */
      victim: PlayerId | null;
      canSave: boolean;
      canPoison: boolean;
      targets: PlayerId[];
    }
  | { kind: 'hunter'; targets: PlayerId[] };

export interface PlayerView {
  id: PlayerId;
  alive: boolean;
  /** บทบาทที่คนดูรู้ (ตัวเอง, เพื่อนหมาป่า, คนตายถ้าเปิด, เจ้าชายที่เปิดตัว, จบเกม) */
  role: RoleId | null;
  cause: PublicCause | null;
}

export type YouView =
  | {
      role: RoleId;
      team: Team;
      alive: boolean;
      prompt: Prompt | null;
      /** คู่รัก — เห็นเฉพาะคู่รักเองและกามเทพ */
      lovers: [PlayerId, PlayerId] | null;
      /** ผู้หยั่งรู้: ผลการส่องทั้งหมด */
      inspections: { day: number; target: PlayerId; wolf: boolean }[];
      /** หมาป่า: เพื่อนในฝูงกดใครเมื่อคืนนี้ */
      pack: { id: PlayerId; acted: boolean; target: PlayerId | null }[] | null;
      /** แม่มด: ยาที่เหลือ */
      potions: { heal: boolean; poison: boolean } | null;
      /** หมอ: ปกป้องใครเมื่อคืนก่อน (คืนนี้ซ้ำไม่ได้) */
      lastProtected: PlayerId | null;
    }
  | {
      role: 'moderator';
      /** สิ่งที่แต่ละคนกดคืนนี้ */
      acts: Record<PlayerId, PlayerId | null>;
      victim: PlayerId | null;
      lovers: [PlayerId, PlayerId] | null;
      potions: { heal: boolean; poison: boolean };
    }
  | { role: 'spectator' };

export interface WerewolfView {
  phase: ViewPhase;
  me: PlayerId;
  you: YouView;
  day: number;
  deadline: number | null;
  players: PlayerView[];
  deck: RoleCounts;
  /** กลางคืน: กดแล้วกี่คนจากกี่คน */
  nightProgress: { acted: number; total: number } | null;
  /** นายพรานที่กำลังเล็ง */
  hunter: PlayerId | null;
  vote: {
    round: number;
    candidates: PlayerId[];
    voted: PlayerId[];
    iVoted: boolean;
    /** null = งดออกเสียง */
    myVote: PlayerId | null;
  } | null;
  voteRounds: VoteRound[];
  events: GameEvent[];
  result: WerewolfResult | null;
  /** มีเฉพาะตอนจบเกม */
  reveal: {
    roles: Record<PlayerId, RoleId>;
    lovers: [PlayerId, PlayerId] | null;
    deaths: Record<PlayerId, Death>;
  } | null;
  scores: Record<PlayerId, number>;
  round: number;
  rounds: number | null;
  matchOver: boolean;
}
