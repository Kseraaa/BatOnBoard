'use client';

import { useEffect } from 'react';
import type { ViewPhase } from '../rules/types';

/**
 * ทั้งหน้าเปลี่ยนตามเวลาในเกม ให้รู้ทันทีว่าตอนนี้กลางคืนหรือกลางวัน แม้ดูแค่จอ:
 * กลางคืน = ฟ้ามืดมีพระจันทร์กับดาว, กลางวัน = ฟ้าสว่างมีพระอาทิตย์, นายพรานเล็ง = ฟ้าโพล้เพล้
 *
 * ตั้ง CSS variable ที่ <html> (Tailwind ใช้ @theme inline สีทุกส่วนของหน้ารวมหัวห้องจึงเปลี่ยนตาม)
 * และภาพพื้นหลังที่ <body> (background-attachment: fixed) ไม่ต้องแก้ CSS ของแพลตฟอร์ม
 * ถอดออกหมดเมื่อออกจากหน้าเกม (กลับล็อบบี้) ธีมนี้ไม่ขึ้นกับโหมดมืดของเครื่อง เพราะเวลาในเกมสำคัญกว่า
 */
export type SkyKind = 'night' | 'day' | 'dusk';

export function skyFor(phase: ViewPhase): SkyKind {
  if (phase === 'night') return 'night';
  if (phase === 'hunter') return 'dusk';
  return 'day';
}

const DARK = {
  '--foreground': 'oklch(0.95 0.01 260)',
  '--card-foreground': 'oklch(0.95 0.01 260)',
  '--muted-foreground': 'oklch(0.76 0.03 265)',
  '--primary': 'oklch(0.78 0.13 75)',
  '--primary-foreground': 'oklch(0.18 0.03 270)',
  '--ring': 'oklch(0.78 0.13 75)',
  '--secondary-foreground': 'oklch(0.93 0.03 260)',
  '--destructive': 'oklch(0.68 0.19 25)',
  '--destructive-foreground': 'oklch(0.99 0 0)',
  '--success': 'oklch(0.75 0.15 150)',
  '--card-back': 'oklch(0.3 0.07 265)',
  '--card-back-ink': 'oklch(0.88 0.09 85)',
};

/** ดาวกระจายทั่วจอ (ตำแหน่งตายตัว — ภาพพื้นหลังติดจอ ไม่เลื่อนตามหน้า) */
const STARS = [
  [6, 8],
  [14, 22],
  [22, 6],
  [31, 17],
  [40, 4],
  [47, 26],
  [55, 12],
  [63, 30],
  [71, 18],
  [93, 22],
  [9, 38],
  [27, 46],
  [52, 41],
  [77, 48],
  [90, 40],
  [18, 62],
  [44, 70],
  [68, 64],
  [86, 78],
  [35, 88],
  [60, 94],
  [4, 84],
]
  .map(
    ([x, y], i) =>
      `radial-gradient(${i % 3 === 0 ? 2 : 1.4}px ${i % 3 === 0 ? 2 : 1.4}px at ${x}% ${y}%, oklch(1 0 0 / ${i % 2 ? 0.7 : 0.95}), transparent)`,
  )
  .join(', ');

const SKIES: Record<SkyKind, { dark: boolean; vars: Record<string, string>; image: string }> = {
  night: {
    dark: true,
    vars: {
      ...DARK,
      '--background': 'oklch(0.17 0.045 272)',
      '--card': 'oklch(0.22 0.05 272 / 0.92)',
      '--muted': 'oklch(0.28 0.05 272)',
      '--border': 'oklch(0.34 0.055 272)',
      '--secondary': 'oklch(0.3 0.05 272)',
    },
    image: [
      // พระจันทร์เต็มดวงมุมขวาบน + แสงรอบ ๆ
      'radial-gradient(circle at 84% 9%, oklch(0.96 0.04 90) 0 26px, oklch(0.96 0.04 90 / 0.28) 28px, oklch(0.96 0.04 90 / 0.08) 60px, transparent 110px)',
      STARS,
      'linear-gradient(180deg, oklch(0.13 0.05 272), oklch(0.2 0.06 285) 70%, oklch(0.24 0.05 290))',
    ].join(', '),
  },
  dusk: {
    dark: true,
    vars: {
      ...DARK,
      '--background': 'oklch(0.2 0.05 330)',
      '--card': 'oklch(0.25 0.05 330 / 0.92)',
      '--muted': 'oklch(0.3 0.05 330)',
      '--border': 'oklch(0.38 0.06 330)',
      '--secondary': 'oklch(0.32 0.05 330)',
    },
    image: [
      'radial-gradient(circle at 84% 22%, oklch(0.85 0.15 60) 0 24px, oklch(0.8 0.16 45 / 0.35) 30px, transparent 110px)',
      'linear-gradient(180deg, oklch(0.3 0.09 300), oklch(0.42 0.13 30) 35%, oklch(0.2 0.05 330) 70%)',
    ].join(', '),
  },
  day: {
    dark: false,
    vars: {
      '--background': 'oklch(0.97 0.025 85)',
      '--foreground': 'oklch(0.23 0.03 60)',
      '--card': 'oklch(0.995 0.006 85 / 0.94)',
      '--card-foreground': 'oklch(0.23 0.03 60)',
      '--muted': 'oklch(0.93 0.03 80)',
      '--muted-foreground': 'oklch(0.47 0.04 60)',
      '--border': 'oklch(0.86 0.04 80)',
      '--primary': 'oklch(0.56 0.16 45)',
      '--primary-foreground': 'oklch(0.99 0 0)',
      '--ring': 'oklch(0.56 0.16 45)',
      '--secondary': 'oklch(0.93 0.05 70)',
      '--secondary-foreground': 'oklch(0.35 0.08 45)',
      '--destructive': 'oklch(0.56 0.21 25)',
      '--destructive-foreground': 'oklch(0.99 0 0)',
      '--success': 'oklch(0.52 0.15 150)',
      '--card-back': 'oklch(0.25 0.06 265)',
      '--card-back-ink': 'oklch(0.88 0.09 85)',
    },
    image: [
      // พระอาทิตย์มุมขวาบน
      'radial-gradient(circle at 84% 7%, oklch(0.96 0.13 92) 0 28px, oklch(0.95 0.13 90 / 0.4) 32px, oklch(0.95 0.12 90 / 0.12) 70px, transparent 130px)',
      'linear-gradient(180deg, oklch(0.84 0.08 230), oklch(0.93 0.05 210) 22%, oklch(0.97 0.025 85) 50%)',
    ].join(', '),
  },
};

/** ใส่ธีมท้องฟ้าให้ทั้งหน้า — ถอดออกเมื่อ unmount */
export function useSkyTheme(kind: SkyKind) {
  useEffect(() => {
    const root = document.documentElement;
    const body = document.body;
    const sky = SKIES[kind];
    for (const [key, value] of Object.entries(sky.vars)) root.style.setProperty(key, value);
    root.style.colorScheme = sky.dark ? 'dark' : 'light';
    root.dataset.werewolfSky = kind;
    body.style.backgroundImage = sky.image;
    body.style.backgroundAttachment = 'fixed';
    body.style.backgroundColor = sky.vars['--background'] ?? '';
    return () => {
      for (const key of Object.keys(sky.vars)) root.style.removeProperty(key);
      root.style.colorScheme = '';
      delete root.dataset.werewolfSky;
      body.style.backgroundImage = '';
      body.style.backgroundAttachment = '';
      body.style.backgroundColor = '';
    };
  }, [kind]);
}
