/**
 * บทบาททั้งหมดของเกม — ไม่ import zod ให้ client ใช้ร่วมได้
 * ชื่อและคำอธิบายที่แสดงอยู่ใน client/messages.ts กติกาเห็นแค่ id
 */
export const ROLE_IDS = [
  'villager',
  'werewolf',
  'seer',
  'doctor',
  'witch',
  'hunter',
  'cupid',
  'prince',
  'lycan',
  'minion',
  'tanner',
  'spellcaster',
  'huntress',
  'aura',
  'mystic',
  'apprentice',
  'mayor',
  'mason',
  'priest',
  'toughguy',
  'diseased',
  'pacifist',
  'idiot',
  'oldhag',
  'revealer',
  'cursed',
  'wolfcub',
  'sorcerer',
] as const;

export type RoleId = (typeof ROLE_IDS)[number];

/** ฝ่าย: ชาวบ้าน / หมาป่า / ตัวตลก (ชนะคนเดียวเมื่อถูกประหาร) */
export type Team = 'village' | 'wolves' | 'tanner';

/** สิ่งที่ทำได้ตอนกลางคืน (ทุกคนต้องกดอะไรสักอย่าง จะได้ไม่มีใครดูออกว่าใครมีพลัง) */
export type NightAction =
  | 'kill'
  | 'inspect' // หมาป่าไหม
  | 'aura' // มีพลังพิเศษไหม (ไม่ใช่ชาวบ้านธรรมดาหรือหมาป่าธรรมดา)
  | 'mystic' // รู้บทบาทจริง
  | 'sorcery' // เป็นผู้หยั่งรู้ไหม (ฝั่งหมาป่า)
  | 'protect'
  | 'silence'
  | 'snipe'
  | 'bless' // นักบวช: อวยพรครั้งเดียวทั้งเกม
  | 'banish' // แม่หมอ: ไล่ออกจากหมู่บ้าน 1 วัน
  | 'reveal' // ผู้เผยตัวตน: ชี้หมาป่า ถูก = หมาป่าตาย ผิด = ตัวเองตาย
  | 'dream';

export interface RoleDef {
  id: RoleId;
  team: Team;
  /**
   * แต้มสมดุล: บวก = ช่วยฝั่งชาวบ้าน ลบ = ช่วยฝั่งหมาป่า
   * รวมทั้งกองใกล้ 0 = สมดุล (ไม่บังคับ แค่ช่วย host จัดไพ่)
   */
  points: number;
  /** จำนวนสูงสุดในกองที่ host จัดเอง */
  max: number;
  night: NightAction;
}

/** แต้มตามตารางที่ผู้ใช้ส่งมา (online-station.net, 2026-11-26) */
export const ROLES: Record<RoleId, RoleDef> = {
  villager: { id: 'villager', team: 'village', points: 1, max: 16, night: 'dream' },
  werewolf: { id: 'werewolf', team: 'wolves', points: -6, max: 5, night: 'kill' },
  seer: { id: 'seer', team: 'village', points: 7, max: 1, night: 'inspect' },
  // บอดีการ์ด: ปกป้องใครก็ได้รวมตัวเอง ห้ามคนเดิมสองคืนติด
  doctor: { id: 'doctor', team: 'village', points: 3, max: 1, night: 'protect' },
  witch: { id: 'witch', team: 'village', points: 4, max: 1, night: 'dream' },
  hunter: { id: 'hunter', team: 'village', points: 3, max: 1, night: 'dream' },
  cupid: { id: 'cupid', team: 'village', points: -3, max: 1, night: 'dream' },
  prince: { id: 'prince', team: 'village', points: 3, max: 1, night: 'dream' },
  lycan: { id: 'lycan', team: 'village', points: -1, max: 1, night: 'dream' },
  minion: { id: 'minion', team: 'wolves', points: -6, max: 1, night: 'dream' },
  // จอมเวท: ทุกคืนสาปใบ้ 1 คน วันรุ่งขึ้นคนนั้นห้ามพูด (ยังโหวตได้)
  spellcaster: { id: 'spellcaster', team: 'village', points: 1, max: 1, night: 'silence' },
  // นายพราน (huntress): ยิงคนตอนกลางคืนได้ครั้งเดียวทั้งเกม (ใช้แล้วกลายเป็นกดเหมือนชาวบ้าน)
  huntress: { id: 'huntress', team: 'village', points: 3, max: 1, night: 'snipe' },
  aura: { id: 'aura', team: 'village', points: 3, max: 1, night: 'aura' },
  mystic: { id: 'mystic', team: 'village', points: 9, max: 1, night: 'mystic' },
  // ศิษย์: ผู้หยั่งรู้ตายแล้วส่องแทน
  apprentice: { id: 'apprentice', team: 'village', points: 4, max: 1, night: 'dream' },
  // นายกเทศมนตรี: เสียงโหวตนับ 2 (ทั้งเสนอชื่อและยืนยัน)
  mayor: { id: 'mayor', team: 'village', points: 2, max: 1, night: 'dream' },
  mason: { id: 'mason', team: 'village', points: 2, max: 3, night: 'dream' },
  priest: { id: 'priest', team: 'village', points: 3, max: 1, night: 'bless' },
  // หนุ่มถึก: ถูกหมาป่ากัดแล้วอยู่ต่อได้อีก 1 วัน ตายเช้าวันถัดไป
  toughguy: { id: 'toughguy', team: 'village', points: 3, max: 1, night: 'dream' },
  // ผู้ป่วยติดเชื้อ: ถูกหมาป่ากัดตาย คืนถัดไปหมาป่ากัดไม่ได้
  diseased: { id: 'diseased', team: 'village', points: 3, max: 1, night: 'dream' },
  // ผู้รักสันติ: โหวตยืนยันได้แค่ "ไม่ประหาร" · ไอ้ทึ่ม: ได้แค่ "ประหาร"
  pacifist: { id: 'pacifist', team: 'village', points: -1, max: 1, night: 'dream' },
  idiot: { id: 'idiot', team: 'village', points: 2, max: 1, night: 'dream' },
  oldhag: { id: 'oldhag', team: 'village', points: 1, max: 1, night: 'banish' },
  revealer: { id: 'revealer', team: 'village', points: 4, max: 1, night: 'reveal' },
  // ผู้ต้องคำสาป: ฝ่ายชาวบ้าน ถูกหมาป่ากัดแล้วไม่ตาย กลายเป็นหมาป่าแทน
  cursed: { id: 'cursed', team: 'village', points: -3, max: 1, night: 'dream' },
  // ลูกหมาป่า: ตายแล้วคืนถัดไปหมาป่ากัดได้ 2 คน
  wolfcub: { id: 'wolfcub', team: 'wolves', points: -8, max: 1, night: 'kill' },
  // นางปีศาจ: ฝั่งหมาป่า ส่องหาผู้หยั่งรู้ หมาป่าไม่รู้จักและไม่นับเป็นหมาป่า
  sorcerer: { id: 'sorcerer', team: 'wolves', points: -3, max: 1, night: 'sorcery' },
  tanner: { id: 'tanner', team: 'tanner', points: -2, max: 1, night: 'dream' },
};

export const teamOf = (role: RoleId): Team => ROLES[role].team;

/** หมาป่าที่กัดคน (ตื่นพร้อมฝูง นับตอนตัดสินผล) */
export const isWolfRole = (role: RoleId): boolean => role === 'werewolf' || role === 'wolfcub';

/** ผู้หยั่งรู้เห็นว่าเป็นหมาป่าไหม — ลูกครึ่งดูเหมือนหมาป่า คนทรยศ/นางปีศาจ/ผู้ต้องคำสาปดูเหมือนคน */
export const looksLikeWolf = (role: RoleId): boolean => isWolfRole(role) || role === 'lycan';

/** ญาณทิพย์เห็นว่ามีพลังพิเศษไหม (ไม่ใช่ชาวบ้านหรือหมาป่าธรรมดา) */
export const looksSpecial = (role: RoleId): boolean => role !== 'villager' && role !== 'werewolf';

/** จำนวนไพ่แต่ละบทบาทในกอง (ไม่มี key = 0) */
export type RoleCounts = Partial<Record<RoleId, number>>;

/** แต้มสมดุลรวมของกอง */
export function balanceOf(deck: RoleCounts): number {
  return ROLE_IDS.reduce((sum, id) => sum + (deck[id] ?? 0) * ROLES[id].points, 0);
}

export function deckSize(deck: RoleCounts): number {
  return ROLE_IDS.reduce((sum, id) => sum + (deck[id] ?? 0), 0);
}

/**
 * ชุดไพ่แนะนำตามจำนวนคน — จัดให้แต้มรวมอยู่ราว -2…+2
 * (เกมจริงหมาป่าได้เปรียบเรื่องรู้จักกันเอง ชุดเล็กจึงเอียงไปทางชาวบ้านนิดหน่อย)
 */
const PRESETS: Record<number, RoleCounts> = {
  5: { werewolf: 1, seer: 1, lycan: 1, villager: 2 },
  6: { werewolf: 1, seer: 1, lycan: 1, villager: 3 },
  7: { werewolf: 2, seer: 1, doctor: 1, villager: 3 },
  8: { werewolf: 2, seer: 1, doctor: 1, hunter: 1, lycan: 1, villager: 2 },
  9: { werewolf: 2, minion: 1, seer: 1, doctor: 1, hunter: 1, villager: 3 },
  10: { werewolf: 2, minion: 1, seer: 1, doctor: 1, hunter: 1, villager: 4 },
  11: { werewolf: 2, minion: 1, seer: 1, doctor: 1, hunter: 1, witch: 1, cupid: 1, villager: 3 },
  12: { werewolf: 3, seer: 1, doctor: 1, hunter: 1, witch: 1, tanner: 1, villager: 4 },
  13: { werewolf: 3, seer: 1, doctor: 1, hunter: 1, witch: 1, tanner: 1, cupid: 1, villager: 4 },
  14: { werewolf: 3, minion: 1, seer: 1, doctor: 1, hunter: 1, witch: 1, prince: 1, villager: 5 },
  15: {
    werewolf: 3,
    minion: 1,
    seer: 1,
    doctor: 1,
    hunter: 1,
    witch: 1,
    prince: 1,
    cupid: 1,
    villager: 5,
  },
  16: {
    werewolf: 4,
    seer: 1,
    doctor: 1,
    hunter: 1,
    witch: 1,
    prince: 1,
    cupid: 1,
    villager: 6,
  },
};

/** ชุดแนะนำของจำนวนคนนี้ (นอกช่วงใช้ชุดที่ใกล้ที่สุดแล้วปรับจำนวนชาวบ้าน) */
export function presetDeck(players: number): RoleCounts {
  const keys = Object.keys(PRESETS).map(Number);
  const n = Math.max(Math.min(...keys), Math.min(Math.max(...keys), players));
  const deck = { ...PRESETS[n] };
  deck.villager = Math.max(0, (deck.villager ?? 0) + players - n);
  return deck;
}

/** หมาป่าได้ไม่เกินนี้ ไม่งั้นหมาป่าชนะตั้งแต่ยังไม่เริ่ม */
export const maxWolvesFor = (players: number) => Math.max(1, Math.ceil(players / 2) - 1);

/**
 * กองที่จะแจกจริงสำหรับ `players` คน (ยังไม่สับ) — ใช้ทั้งตอนแจกและแสดงในตั้งค่า
 * - ไพ่น้อยกว่าคน → เติมชาวบ้าน
 * - ไพ่มากกว่าคน → ตัดออกแบบสุ่ม (ส่ง `pick` มาเลือก) แต่เหลือหมาป่าอย่างน้อย 1 ตัวเสมอ
 * - หมาป่าเกิน `maxWolvesFor` → เปลี่ยนตัวที่เกินเป็นชาวบ้าน
 *
 * `pick(n)` คืน index สุ่มใน [0, n) — ไม่ใส่ = ตัดจากท้ายรายการ (ใช้แสดงตัวอย่าง)
 */
export function dealtDeck(
  deck: RoleCounts,
  players: number,
  pick: (n: number) => number = (n) => n - 1,
): RoleId[] {
  const cards: RoleId[] = ROLE_IDS.flatMap((id) => Array.from({ length: deck[id] ?? 0 }, () => id));
  if (!cards.includes('werewolf')) cards.push('werewolf');
  // ตัดไพ่ที่เกินโดยไม่แตะหมาป่าตัวแรก
  const firstWolf = cards.indexOf('werewolf');
  const rest = cards.filter((_, i) => i !== firstWolf);
  while (rest.length > players - 1) rest.splice(pick(rest.length), 1);
  const hand: RoleId[] = ['werewolf', ...rest];
  while (hand.length < players) hand.push('villager');

  let extraWolves = hand.filter((r) => r === 'werewolf').length - maxWolvesFor(players);
  for (let i = hand.length - 1; i > 0 && extraWolves > 0; i -= 1) {
    if (hand[i] === 'werewolf') {
      hand[i] = 'villager';
      extraWolves -= 1;
    }
  }
  return hand;
}

export function countRoles(roles: readonly RoleId[]): RoleCounts {
  const counts: RoleCounts = {};
  for (const r of roles) counts[r] = (counts[r] ?? 0) + 1;
  return counts;
}
