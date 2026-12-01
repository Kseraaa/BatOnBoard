/**
 * โทนสีมืด/สว่าง: ค่าเริ่มต้นตามเครื่อง ผู้เล่นสลับเองได้ และจำไว้ใน localStorage
 * ผลลัพธ์อยู่ที่ `<html data-theme>` ที่เดียว CSS (`globals.css`, `clay.css`, variant `dark:`) อ่านจากตรงนี้
 * ห้ามใช้ `prefers-color-scheme` ใน CSS หรือคอมโพเนนต์โดยตรง ไม่งั้นจุดนั้นจะไม่เปลี่ยนตามปุ่ม
 */
export type Theme = 'light' | 'dark';

const KEY = 'batonboard:theme';
const SYSTEM_DARK = '(prefers-color-scheme: dark)';

/** สีแถบของเบราว์เซอร์บนมือถือ (ตรงกับ --clay-ground) */
export const THEME_COLORS: Record<Theme, string> = { light: '#d9f1e6', dark: '#15242a' };

/** โทนที่ใช้จริง: ค่าที่เลือกไว้ก่อน ไม่มี (หรือค่าเสีย) = ตามเครื่อง */
export function resolveTheme(saved: string | null, systemDark: boolean): Theme {
  if (saved === 'light' || saved === 'dark') return saved;
  return systemDark ? 'dark' : 'light';
}

/** ค่าที่ต้องจำเมื่อเลือกโทนนี้ null = ตรงกับเครื่องอยู่แล้ว กลับไปตามเครื่อง */
export function overrideFor(theme: Theme, systemDark: boolean): Theme | null {
  return theme === resolveTheme(null, systemDark) ? null : theme;
}

/**
 * รันใน <head> ก่อนหน้าเว็บแสดง จึงไม่แวบเป็นอีกโทนก่อน (ต้องให้ผลเหมือน resolveTheme มีเทสต์ตรวจ)
 */
export const THEME_SCRIPT = `(function(){var s=null;try{s=localStorage.getItem('${KEY}')}catch(e){}var d=s==='dark'||(s!=='light'&&matchMedia('${SYSTEM_DARK}').matches);document.documentElement.dataset.theme=d?'dark':'light'})()`;

function readSaved(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
/** undefined = ยังไม่ได้กดในแท็บนี้ ใช้ค่าที่บันทึกไว้ (เก็บในแท็บด้วย เผื่อเครื่องเขียน localStorage ไม่ได้) */
let chosen: Theme | null | undefined;

const systemDark = () => window.matchMedia(SYSTEM_DARK).matches;

function apply() {
  const saved = chosen === undefined ? readSaved() : chosen;
  document.documentElement.dataset.theme = resolveTheme(saved, systemDark());
  for (const listener of listeners) listener();
}

/** สลับในแท็บอื่นของเบราว์เซอร์เดียวกัน (key null = ล้างทั้งหมด) */
function onStorage(e: StorageEvent) {
  if (e.key !== KEY && e.key !== null) return;
  chosen = undefined;
  apply();
}

export const themeStore = {
  get: (): Theme => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),

  toggle() {
    chosen = overrideFor(themeStore.get() === 'dark' ? 'light' : 'dark', systemDark());
    try {
      if (chosen === null) window.localStorage.removeItem(KEY);
      else window.localStorage.setItem(KEY, chosen);
    } catch {
      // เก็บไม่ได้ก็ยังสลับได้จนกว่าจะปิดแท็บ
    }
    apply();
  },

  subscribe(listener: () => void) {
    if (listeners.size === 0) {
      window.matchMedia(SYSTEM_DARK).addEventListener('change', apply);
      window.addEventListener('storage', onStorage);
    }
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
      if (listeners.size > 0) return;
      window.matchMedia(SYSTEM_DARK).removeEventListener('change', apply);
      window.removeEventListener('storage', onStorage);
    };
  },
};
