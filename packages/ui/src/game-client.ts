import type { ComponentType } from 'react';

/**
 * สัญญาระหว่างเว็บกับหน้าจอของแต่ละเกม — เว็บไม่รู้จักกติกาเกม
 * แค่ส่ง view ที่ได้จาก server กับข้อมูลห้องให้ Screen ของเกมวาดเอง
 */
export type Locale = 'th' | 'en';
export type LocalizedText = Record<Locale, string>;

export interface PlayerInfo {
  id: string;
  name: string;
  online: boolean;
}

export interface GameScreenProps {
  /** view จาก server (playerView ของผู้เล่นคนนี้) — เกมแปลง type เอง */
  view: unknown;
  players: PlayerInfo[];
  /** ตั้งค่าห้องตอนเริ่มเกม (ข้อมูลสาธารณะ ผ่าน optionsSchema ของเกมแล้ว) — เกมแปลง type เอง */
  options: unknown;
  me: string;
  hostId: string;
  /** serverNow - เวลาเครื่อง ใช้กับ Countdown */
  serverOffset: number;
  locale: Locale;
  /** ส่ง action ผ่าน 'game:action' คืนรหัส error หรือ null ถ้าสำเร็จ */
  sendAction(action: unknown): Promise<string | null>;
  /** แปลรหัส error ระดับแพลตฟอร์ม (เกมแปลรหัสของตัวเองก่อน) */
  platformError(code: string): string;
}

/** ตัวเลือกส่วนตัวในล็อบบี้ (ข้างชื่อผู้เล่น) เช่น สีประจำตัว */
export interface LobbyPickProps {
  /** ค่าที่ผู้เล่นคนนี้เลือก undefined = ยังไม่เลือก (สุ่ม) */
  value: unknown;
  /** ค่าที่คนอื่นเลือกไปแล้ว */
  taken: unknown[];
  options: unknown;
  locale: Locale;
  /** แก้ได้ไหม (ของตัวเอง หรือ host แก้แทนบอท) */
  editable: boolean;
  /** null = ไม่เลือก (สุ่ม) */
  onChange(pick: unknown): void;
}

export interface GameSettingsProps {
  options: unknown;
  /** จำนวนผู้เล่นในล็อบบี้ตอนนี้ (ไม่รวมผู้ดำเนินเกม) — ใช้แสดงตัวอย่าง เช่น ชุดไพ่ตามจำนวนคน */
  playerCount?: number;
  /** คนในห้องตอนนี้ — ใช้ในตั้งค่าที่ต้องเลือกผู้เล่น เช่น ผู้ดำเนินเกม */
  players?: { id: string; name: string; bot: boolean; host: boolean }[];
  locale: Locale;
  editable: boolean;
  onChange(options: unknown): void;
}

export interface GameIntroProps {
  locale: Locale;
  /** จำนวนผู้เล่น (ไม่รวมผู้ดำเนินเกม) */
  playerCount: number;
  /** เรียกเมื่อฉากจบ (`useScene` เรียกให้เอง) */
  onDone(): void;
}

/**
 * ฉากเปิดของเกมตอนกดเริ่มจากล็อบบี้ แพลตฟอร์มจัดการคลุมจอ ข้าม และเผยหน้าเกมให้
 * ฉากไม่ได้รับ view โดยตั้งใจ ทุกคนจึงเห็นเหมือนกันและบอกใบ้บทบาทไม่ได้
 * ควรจบใน ~4 วินาที วาดด้วย CSS/SVG (ไม่ใช้วิดีโอ ภาพใหญ่ หรือ library) และทนการ mount ซ้ำ
 */
export interface GameIntro {
  /** สีที่ขยายคลุมจอก่อนฉากเริ่ม = พื้นหลังของฉาก */
  background: string;
  /** สีตัวหนังสือบนพื้นนั้น (รวมปุ่มข้าม) */
  color: string;
  /** ต้องเป็น dynamic import เพื่อแยกไฟล์ หน้าอื่นจะได้ไม่ต้องโหลด */
  load(): Promise<{ default: ComponentType<GameIntroProps> }>;
}

/**
 * วิธีสื่อสารระหว่างเล่น (หน้าหลักแยกเกมตามนี้)
 * - `in-app`: ทุกอย่างอยู่บนจอ ไม่ต้องคุยกันนอกเว็บ
 * - `together`: ต้องคุยกันเอง — นั่งด้วยกัน หรือ Discord/LINE call
 */
export type GameMode = 'in-app' | 'together';

export interface GameClient {
  id: string;
  displayName: LocalizedText;
  description: LocalizedText;
  minPlayers: number;
  maxPlayers: number;
  mode: GameMode;
  /** ไอคอน pixel art: แต่ละแถวเป็นสตริง `#` = ช่องทึบ ตัวอื่น = ว่าง (ทุกแถวยาวเท่ากัน) */
  icon: readonly string[];
  /**
   * ความกว้างหน้าจอระหว่างเล่น: `narrow` (ค่าเริ่มต้น) = คอลัมน์มือถือ `max-w-md`
   * `wide` = ขยายตามจอ (เช่น เกมกระดานที่อยากให้แท็บเล็ต/คอมเห็นโต๊ะใหญ่ขึ้น)
   */
  layout?: 'narrow' | 'wide';
  /**
   * ตรงกับ `GameDefinition.hostModerates`: true = host ไม่ร่วมเล่น (ล็อบบี้นับผู้เล่นโดยไม่รวม host)
   * server ตัดสินจริงเสมอ ฟังก์ชันนี้มีไว้แสดงจำนวนในล็อบบี้ให้ตรงเท่านั้น
   */
  hostModerates?(options: unknown): boolean;
  /** ตรงกับ `GameDefinition.moderatorFor`: ผู้เล่นที่ถูกเลือกเป็นผู้ดำเนินเกม (null = host) ใช้แสดงป้ายในล็อบบี้ */
  moderatorFor?(options: unknown): string | null;
  Screen: ComponentType<GameScreenProps>;
  /** ฉากเปิดของเกมเอง ไม่ใส่ = หน้าโหลดกลาง (ไอคอนกับชื่อเกม) */
  intro?: GameIntro;
  /** ตัวเลือกส่วนตัวในล็อบบี้ ตรงกับ `GameDefinition.lobbyPick` */
  LobbyPick?: ComponentType<LobbyPickProps>;
  Settings?: ComponentType<GameSettingsProps>;
}
