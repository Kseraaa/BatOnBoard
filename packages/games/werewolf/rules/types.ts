import type { PlayerId } from '@batonboard/engine';
import type { NightAction, RoleCounts, RoleId, Team } from './roles';

/**
 * เริ่มที่ day 1 (คุยกันก่อน) → voting (เสนอชื่อขึ้นแท่น) → defense (คนบนแท่นแก้ตัว)
 * → trial (โหวตยืนยันประหาร) → [hunter] → night 1 (ทุกคนกดพร้อมกัน) → witch (ถ้าแม่มดยังมียา
 * — view แสดงเป็น night) → [hunter] → day 2 … → over
 * ไม่มีใครถูกเสนอชื่อ หรือโหวตยืนยันไม่ผ่าน = เข้ากลางคืนเลย
 */
export type Phase = 'night' | 'witch' | 'hunter' | 'day' | 'voting' | 'defense' | 'trial' | 'over';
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
export type DeathCause =
  'wolves' | 'poison' | 'sniped' | 'revealed' | 'lynch' | 'shot' | 'heartbreak' | 'left';
export type PublicCause = 'night' | 'lynch' | 'shot' | 'heartbreak' | 'left';

/** เหตุการณ์สาธารณะ เรียงตามเวลา (บันทึกหมู่บ้าน) */
export type GameEvent =
  /** เช้าวันที่ day: คนที่ตายเมื่อคืน (ไม่บอกสาเหตุ) */
  | { type: 'dawn'; day: number; died: PlayerId[] }
  /** จอมเวทสาปใบ้: วันนี้คนนี้ห้ามพูด */
  | { type: 'silenced'; day: number; target: PlayerId }
  /** แม่หมอไล่ออกจากหมู่บ้าน: วันนี้คนนี้โหวตไม่ได้และขึ้นแท่นไม่ได้ */
  | { type: 'banished'; day: number; target: PlayerId }
  /** ถูกโหวตประหารแต่รอดเพราะพรของนักบวช */
  | { type: 'blessed'; day: number; target: PlayerId }
  /** ผลโหวตเสนอชื่อ: target ขึ้นแท่น — null = ไม่มีใครถูกเสนอ (คะแนนไม่ชนะเสียงงด) */
  | { type: 'nominated'; day: number; target: PlayerId | null }
  /** ผลโหวตยืนยัน: ประหาร */
  | { type: 'lynch'; day: number; target: PlayerId; yes: number; total: number }
  /** ผลโหวตยืนยัน: เสียงไม่พอ รอดจากแท่น */
  | { type: 'spared'; day: number; target: PlayerId; yes: number; total: number }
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

/** ผลการส่องของคนที่ส่อง (ผู้หยั่งรู้ ศิษย์ ญาณทิพย์ เทพผู้รู้แจ้ง นางปีศาจ) */
export interface Inspection {
  by: PlayerId;
  day: number;
  target: PlayerId;
  /** wolf = หมาป่าไหม, special = มีพลังพิเศษไหม, role = บทบาทจริง, seer = เป็นผู้หยั่งรู้ไหม */
  kind: 'wolf' | 'special' | 'role' | 'seer';
  yes: boolean;
  /** เฉพาะ kind role */
  role: RoleId | null;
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
  /** บอดีการ์ดปกป้องใครเมื่อคืนก่อน (ห้ามซ้ำสองคืนติด) */
  lastProtected: PlayerId | null;
  inspections: Inspection[];
  princeRevealed: boolean;
  /** นายพรานที่ต้องยิงก่อนไปต่อ */
  hunters: PlayerId[];
  /** หลังนายพรานยิงจะไป phase ไหน */
  afterHunter: 'day' | 'night';
  voting: { candidates: PlayerId[]; ballots: Record<PlayerId, PlayerId | null> } | null;
  voteRounds: VoteRound[];
  /** คนบนแท่น (ช่วง defense/trial) และบัตรโหวตยืนยัน (ลับจนปิด) true = ประหาร */
  trial: { target: PlayerId; ballots: Record<PlayerId, boolean> } | null;
  /** โหวตยืนยันครั้งล่าสุดของวันนี้ (ปิดแล้ว เปิดเผยได้) null ในบัตร = ไม่ได้โหวต */
  lastTrial: { target: PlayerId; ballots: Record<PlayerId, boolean | null> } | null;
  /** คนที่ถูกสาปใบ้ของวันนี้ (ห้ามพูด) */
  silenced: PlayerId | null;
  /** คนที่แม่หมอไล่ออกวันนี้ (โหวตไม่ได้ ขึ้นแท่นไม่ได้) */
  banished: PlayerId | null;
  /** คนที่นักบวชอวยพรไว้ (รอดการถูกกำจัดครั้งถัดไป) */
  blessed: PlayerId | null;
  priestUsed: boolean;
  /** หนุ่มถึกที่ถูกกัด — ตายเช้าวันถัดไป */
  wounded: PlayerId | null;
  /** คืนนี้หมาป่ากัดไม่ได้ (กัดผู้ป่วยติดเชื้อเมื่อคืนก่อน) */
  wolvesSick: boolean;
  /** คืนนี้หมาป่ากัดได้ 2 คน (ลูกหมาป่าตาย) */
  cubRage: boolean;
  /** เหยื่อคนที่สองของหมาป่า (ลับ) */
  extraVictim: PlayerId | null;
  /** นายพราน (huntress)ใช้กระสุนแล้ว */
  huntressUsed: boolean;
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
  /** เสนอชื่อขึ้นแท่น null = งดออกเสียง (นับเป็นฝ่าย "ไม่เสนอใคร") */
  | { type: 'VOTE'; target: PlayerId | null }
  /** โหวตยืนยัน: true = ประหารคนบนแท่น */
  | { type: 'TRIAL'; kill: boolean }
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
      /** หมาป่า: ฝูงยังเลือกไม่ตรงกัน กดเปลี่ยนเป้าได้ */
      canChange: boolean;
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
      /** ผลการส่องของตัวเองทั้งหมด */
      inspections: Inspection[];
      /** หมาป่า: เพื่อนในฝูงกดใครเมื่อคืนนี้ */
      pack: { id: PlayerId; acted: boolean; target: PlayerId | null }[] | null;
      /** แม่มด: ยาที่เหลือ */
      potions: { heal: boolean; poison: boolean } | null;
      /** บอดีการ์ด: ปกป้องใครเมื่อคืนก่อน (คืนนี้ซ้ำไม่ได้) */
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
  /** คนที่ถูกสาปใบ้วันนี้ */
  silenced: PlayerId | null;
  /** คนที่ถูกไล่ออกจากหมู่บ้านวันนี้ */
  banished: PlayerId | null;
  /** คนบนแท่น (defense/trial) และความคืบหน้าโหวตยืนยัน */
  trial: {
    target: PlayerId;
    /** โหวตได้กี่คน (คนเป็น ไม่รวมคนบนแท่นและคนถูกใบ้) */
    eligible: number;
    voted: PlayerId[];
    iVoted: boolean;
    myVote: boolean | null;
  } | null;
  lastTrial: { target: PlayerId; ballots: Record<PlayerId, boolean | null> } | null;
  vote: {
    round: number;
    candidates: PlayerId[];
    voted: PlayerId[];
    iVoted: boolean;
    /** null = งดออกเสียง */
    myVote: PlayerId | null;
    /** โหวตได้กี่คน (คนเป็น ไม่รวมคนถูกใบ้) */
    eligible: number;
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
