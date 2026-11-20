import type { GameClient } from '@batonboard/ui';
import { MAX_PLAYERS, MIN_PLAYERS } from '../rules/constants';
import type { WerewolfOptions } from '../rules/types';
import { WEREWOLF_ICON } from './icon';
import { GAME_DESCRIPTION, GAME_DISPLAY_NAME } from './messages';
import { WerewolfScreen } from './screen';
import { WerewolfSettings } from './settings';

export { GAME_DESCRIPTION, GAME_DISPLAY_NAME, ROLE_EMOJI, werewolfMessages } from './messages';
export type { WerewolfMessages } from './messages';
export { WerewolfScreen } from './screen';
export { WerewolfSettings } from './settings';

/** หน้าจอของเกมที่เว็บลงทะเบียนใน apps/web/src/games.ts */
export const werewolfClient: GameClient = {
  id: 'werewolf',
  displayName: GAME_DISPLAY_NAME,
  description: GAME_DESCRIPTION,
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  // ถกเถียงกันเองตอนกลางวัน (นั่งด้วยกันหรือ Discord/LINE call) ส่วนกลางคืนกดบนจอ
  mode: 'together',
  icon: WEREWOLF_ICON,
  // ตรงกับกติกา: มี options.moderator = มีผู้ดำเนินเกม (คนที่ host เลือก) ไม่มี = ทุกคนเล่น
  hostModerates: (options) => (options as Partial<WerewolfOptions> | null)?.moderator !== undefined,
  moderatorFor: (options) => (options as Partial<WerewolfOptions> | null)?.moderator ?? null,
  Screen: WerewolfScreen,
  Settings: WerewolfSettings,
};
