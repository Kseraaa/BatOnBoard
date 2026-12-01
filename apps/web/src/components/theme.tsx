'use client';

import { cn, PixelIcon } from '@batonboard/ui';
import { useEffect, useSyncExternalStore } from 'react';
import { THEME_COLORS, themeStore } from '@/lib/theme';
import type { Theme } from '@/lib/theme';
import { useT } from '@/messages';

const SUN = [
  '.....#.....',
  '.#.......#.',
  '...#####...',
  '..#######..',
  '..#######..',
  '#.#######.#',
  '..#######..',
  '..#######..',
  '...#####...',
  '.#.......#.',
  '.....#.....',
];

const MOON = [
  '....####...',
  '..####.....',
  '.####......',
  '.###.......',
  '####.......',
  '####.......',
  '####......#',
  '.####....##',
  '.##########',
  '..########.',
  '....####...',
];

/** โทนที่ใช้อยู่ null = ยังไม่รู้ (ฝั่ง server และก่อน hydrate) */
export function useTheme(): Theme | null {
  return useSyncExternalStore<Theme | null>(themeStore.subscribe, themeStore.get, () => null);
}

/** อยู่ใน layout ทุกหน้า (รวมในเกม): เปลี่ยนตามเครื่อง/แท็บอื่น และให้แถบเบราว์เซอร์สีตรงกับโทน */
export function ThemeSync() {
  const theme = useTheme();
  useEffect(() => {
    if (!theme) return;
    for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
      meta.content = THEME_COLORS[theme];
    }
  }, [theme]);
  return null;
}

/**
 * ปุ่มสลับโทน แสดงไอคอนของโทนที่จะเปลี่ยนไป
 * เลือกไอคอนด้วย CSS (`dark:`) ไม่ใช่ state ไอคอนจึงถูกตั้งแต่เฟรมแรก
 */
export function ThemeToggle({ className }: { className?: string }) {
  const t = useT();
  return (
    <button
      type="button"
      data-testid="theme-toggle"
      data-slot="button"
      data-variant="outline"
      data-size="sm"
      aria-label={t.theme.toggle}
      title={t.theme.toggle}
      className={cn(
        'grid size-12 shrink-0 cursor-pointer place-items-center focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring',
        className,
      )}
      onClick={themeStore.toggle}
    >
      <PixelIcon rows={MOON} className="size-5.5 dark:hidden" />
      <PixelIcon rows={SUN} className="hidden size-5.5 dark:block" />
    </button>
  );
}
