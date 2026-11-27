'use client';

import { cn, PixelAvatar, prefersReducedMotion } from '@batonboard/ui';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { PlayerId } from '@batonboard/engine';
import type { GameEvent, ViewPhase, WerewolfView } from '../rules/types';
import type { WerewolfMessages } from './messages';

/**
 * ประกาศเหตุการณ์สำคัญแบบเต็มจอ ให้ทุกคนรู้ว่าเพิ่งเกิดอะไรขึ้น (คนตาย, ขึ้นแท่น, ประหาร, เข้ากลางคืน …)
 * - ดูจาก view สองครั้งติดกัน: event ใหม่ + การเปลี่ยนเข้ากลางคืน — view แรกหลังเปิดหน้าไม่นับ รีเฟรชแล้วไม่เล่นซ้ำ
 * - เล่นทีละอัน ปิดเองตามเวลา และไม่บังการกด (pointer-events: none) เกมจึงไม่สะดุด
 * - วาดผ่าน portal ที่ body เพราะหน้าห้องมี transform ครอบเกม ทำให้ fixed อิงกรอบนั้นแทนจอ
 * - ไม่เปิดเผยอะไรเกิน view: คนตายตอนกลางคืนไม่บอกสาเหตุ (ใช้รอยกรงเล็บเหมือนกันหมด)
 */
export type AnnounceKind =
  | 'night'
  | 'killed'
  | 'safe'
  | 'nominated'
  | 'no-nominee'
  | 'lynched'
  | 'spared'
  | 'prince'
  | 'shot'
  | 'heartbreak'
  | 'silenced'
  | 'banished'
  | 'blessed';

export interface Announcement {
  id: number;
  kind: AnnounceKind;
  icon: string;
  title: string;
  /** คนที่เกี่ยวข้อง (แสดงอวตาร + ชื่อ) */
  players: PlayerId[];
  caption: string;
}

const SHOW_MS = 2800;
const SHOW_REDUCED_MS = 2000;

/** แปลง event เป็นประกาศ — ฟังก์ชันบริสุทธิ์ (เทสต์ได้) */
export function announcementsFor(
  events: readonly GameEvent[],
  m: WerewolfMessages,
  nameOf: (id: string) => string,
): Omit<Announcement, 'id'>[] {
  return events.flatMap((e): Omit<Announcement, 'id'>[] => {
    switch (e.type) {
      case 'dawn':
        return e.died.length > 0
          ? [
              {
                kind: 'killed',
                icon: '🐾',
                title: m.announce.dawn(e.day),
                players: e.died,
                caption: m.announce.killed,
              },
            ]
          : [
              {
                kind: 'safe',
                icon: '🌅',
                title: m.announce.dawn(e.day),
                players: [],
                caption: m.announce.nobodyDied,
              },
            ];
      case 'silenced':
        return [
          {
            kind: 'silenced',
            icon: '🤐',
            title: '',
            players: [e.target],
            caption: m.announce.silenced,
          },
        ];
      case 'nominated':
        return e.target
          ? [
              {
                kind: 'nominated',
                icon: '⚖️',
                title: '',
                players: [e.target],
                caption: m.announce.nominated,
              },
            ]
          : [
              {
                kind: 'no-nominee',
                icon: '🤷',
                title: '',
                players: [],
                caption: m.announce.noNominee,
              },
            ];
      case 'lynch':
        return [
          {
            kind: 'lynched',
            icon: '⚰️',
            title: m.news.tally(e.yes, e.total),
            players: [e.target],
            caption: m.announce.lynched,
          },
        ];
      case 'spared':
        return [
          {
            kind: 'spared',
            icon: '🕊️',
            title: m.news.tally(e.yes, e.total),
            players: [e.target],
            caption: m.announce.spared,
          },
        ];
      case 'banished':
        return [
          {
            kind: 'banished',
            icon: '🏚️',
            title: '',
            players: [e.target],
            caption: m.announce.banished,
          },
        ];
      case 'blessed':
        return [
          {
            kind: 'blessed',
            icon: '🙏',
            title: '',
            players: [e.target],
            caption: m.announce.blessed,
          },
        ];
      case 'prince':
        return [
          {
            kind: 'prince',
            icon: '👑',
            title: '',
            players: [e.target],
            caption: m.announce.prince,
          },
        ];
      case 'shot':
        return e.target
          ? [
              {
                kind: 'shot',
                icon: '🏹',
                title: '',
                players: [e.target],
                caption: m.announce.shot(nameOf(e.by)),
              },
            ]
          : [];
      case 'heartbreak':
        return [
          {
            kind: 'heartbreak',
            icon: '💔',
            title: '',
            players: [e.target],
            caption: m.announce.heartbreak,
          },
        ];
      case 'left':
        return [];
    }
  });
}

export function Announcer({
  view,
  m,
  nameOf,
}: {
  view: WerewolfView;
  m: WerewolfMessages;
  nameOf(id: string): string;
}) {
  const seen = useRef<{ events: number; phase: ViewPhase; round: number } | null>(null);
  const nextId = useRef(0);
  const [queue, setQueue] = useState<Announcement[]>([]);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    const prev = seen.current;
    seen.current = { events: view.events.length, phase: view.phase, round: view.round };
    // view แรก (เปิดหน้า/รีเฟรช) หรือเกมใหม่ = ไม่เล่นย้อนหลัง
    if (!prev || prev.round !== view.round || view.events.length < prev.events) return;
    const items = announcementsFor(view.events.slice(prev.events), m, nameOf);
    if (view.phase === 'night' && prev.phase !== 'night') {
      items.push({
        kind: 'night',
        icon: '🌙',
        title: m.announce.nightFalls(view.day),
        players: [],
        caption: m.announce.nightSub,
      });
    }
    if (items.length === 0) return;
    setQueue((q) => [...q, ...items.map((a) => ({ ...a, id: (nextId.current += 1) }))]);
    // nameOf/m เปลี่ยนทุก render แต่ใช้แค่ตอนมี event ใหม่
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.events.length, view.phase, view.round]);

  const current = queue[0];
  useEffect(() => {
    if (!current) return;
    const t = window.setTimeout(
      () => setQueue((q) => q.slice(1)),
      prefersReducedMotion() ? SHOW_REDUCED_MS : SHOW_MS,
    );
    return () => window.clearTimeout(t);
  }, [current]);

  if (!mounted || !current) return null;
  return createPortal(<Overlay key={current.id} a={current} nameOf={nameOf} />, document.body);
}

const TONE: Record<AnnounceKind, string> = {
  night: 'from-[oklch(0.14_0.05_272/0.92)] to-[oklch(0.22_0.07_285/0.92)]',
  killed: 'from-[oklch(0.18_0.06_20/0.92)] to-[oklch(0.1_0.02_20/0.94)]',
  safe: 'from-[oklch(0.55_0.1_230/0.88)] to-[oklch(0.75_0.12_80/0.88)]',
  nominated: 'from-[oklch(0.22_0.05_60/0.92)] to-[oklch(0.14_0.03_60/0.94)]',
  'no-nominee': 'from-[oklch(0.25_0.02_260/0.9)] to-[oklch(0.16_0.02_260/0.92)]',
  lynched: 'from-[oklch(0.2_0.07_25/0.94)] to-[oklch(0.08_0.02_25/0.95)]',
  spared: 'from-[oklch(0.35_0.06_200/0.9)] to-[oklch(0.2_0.04_220/0.92)]',
  prince: 'from-[oklch(0.35_0.1_85/0.92)] to-[oklch(0.2_0.06_70/0.94)]',
  shot: 'from-[oklch(0.2_0.06_40/0.94)] to-[oklch(0.1_0.02_40/0.95)]',
  heartbreak: 'from-[oklch(0.3_0.12_350/0.92)] to-[oklch(0.15_0.05_350/0.94)]',
  silenced: 'from-[oklch(0.25_0.08_300/0.92)] to-[oklch(0.14_0.04_300/0.94)]',
  banished: 'from-[oklch(0.25_0.05_150/0.92)] to-[oklch(0.14_0.03_150/0.94)]',
  blessed: 'from-[oklch(0.45_0.08_90/0.9)] to-[oklch(0.25_0.05_80/0.92)]',
};

function Overlay({ a, nameOf }: { a: Announcement; nameOf(id: string): string }) {
  const root = useRef<HTMLDivElement>(null);
  const icon = useRef<HTMLDivElement>(null);
  const motion = !prefersReducedMotion();

  useEffect(() => {
    if (!motion) return;
    const anims: Animation[] = [];
    const el = root.current;
    const ic = icon.current;
    if (el?.animate) {
      anims.push(
        el.animate(
          [
            { opacity: 0 },
            { opacity: 1, offset: 0.12 },
            { opacity: 1, offset: 0.86 },
            { opacity: 0 },
          ],
          { duration: SHOW_MS, fill: 'both' },
        ),
      );
    }
    if (ic?.animate) {
      const keyframes: Keyframe[] =
        a.kind === 'night'
          ? [
              { transform: 'translateY(60px) scale(0.6)', opacity: 0 },
              { transform: 'translateY(0) scale(1)', opacity: 1 },
            ]
          : a.kind === 'nominated' || a.kind === 'lynched'
            ? [
                { transform: 'translateY(-80px) rotate(-20deg)', opacity: 0 },
                { transform: 'translateY(6px) rotate(4deg)', opacity: 1, offset: 0.7 },
                { transform: 'none', opacity: 1 },
              ]
            : a.kind === 'heartbreak'
              ? [
                  { transform: 'scale(1)' },
                  { transform: 'scale(1.3)', offset: 0.4 },
                  { transform: 'scale(0.9) rotate(-8deg)' },
                ]
              : [
                  { transform: 'scale(0.3)', opacity: 0 },
                  { transform: 'scale(1.15)', opacity: 1, offset: 0.7 },
                  { transform: 'scale(1)', opacity: 1 },
                ];
      anims.push(
        ic.animate(keyframes, { duration: 650, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' }),
      );
    }
    return () => anims.forEach((x) => x.cancel());
  }, [a.kind, motion]);

  return (
    <div
      ref={root}
      role="status"
      aria-live="assertive"
      data-testid="announcement"
      data-kind={a.kind}
      className={cn(
        'pointer-events-none fixed inset-0 z-[60] grid place-items-center bg-gradient-to-b p-6 text-center text-white',
        TONE[a.kind],
      )}
    >
      {a.kind === 'killed' && motion && <ClawMarks />}
      {a.kind === 'night' && motion && <Stars />}
      <div className="relative flex w-full min-w-0 max-w-sm flex-col items-center gap-3">
        {a.title && (
          <p className="text-sm font-semibold uppercase tracking-[0.25em] opacity-85">{a.title}</p>
        )}
        <div ref={icon} aria-hidden className="text-7xl leading-none drop-shadow-lg">
          {a.icon}
        </div>
        {a.players.length > 0 && (
          <div className="flex flex-wrap justify-center gap-3">
            {a.players.map((id, i) => (
              <Rise key={id} delay={200 + i * 150} enabled={motion}>
                <div className="flex flex-col items-center gap-1">
                  <PixelAvatar
                    name={nameOf(id)}
                    className={cn(
                      'size-14 rounded-xl ring-2 ring-white/70',
                      (a.kind === 'killed' ||
                        a.kind === 'lynched' ||
                        a.kind === 'shot' ||
                        a.kind === 'heartbreak') &&
                        'grayscale',
                    )}
                  />
                  <span className="max-w-28 truncate text-lg font-black">{nameOf(id)}</span>
                </div>
              </Rise>
            ))}
          </div>
        )}
        <p
          className={cn(
            'w-full text-balance break-words text-xl font-black sm:text-2xl [text-shadow:0_2px_12px_rgb(0_0_0/0.5)]',
            motion && 'animate-stamp',
          )}
        >
          {a.caption}
        </p>
      </div>
    </div>
  );
}

function Rise({
  delay,
  enabled,
  children,
}: {
  delay: number;
  enabled: boolean;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el?.animate) return;
    const a = el.animate(
      [
        { transform: 'translateY(16px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 450, delay, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'both' },
    );
    return () => a.cancel();
  }, [delay, enabled]);
  return <div ref={ref}>{children}</div>;
}

/** รอยกรงเล็บ 3 เส้น ขีดตามกันทแยงจอ — คนตายตอนกลางคืน */
function ClawMarks() {
  const refs = useRef<(HTMLSpanElement | null)[]>([]);
  useEffect(() => {
    const anims = refs.current.map((el, i) =>
      el?.animate?.(
        [
          { transform: 'rotate(-35deg) scaleX(0)', opacity: 1 },
          { transform: 'rotate(-35deg) scaleX(1)', opacity: 1, offset: 0.5 },
          { transform: 'rotate(-35deg) scaleX(1)', opacity: 0.35 },
        ],
        { duration: 900, delay: 120 + i * 110, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'both' },
      ),
    );
    return () => anims.forEach((x) => x?.cancel());
  }, []);
  return (
    <div aria-hidden className="absolute inset-0 overflow-hidden">
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          className="absolute left-[8%] h-3 w-[90%] origin-left rounded-full bg-[oklch(0.6_0.22_25)] shadow-[0_0_24px_oklch(0.6_0.22_25)]"
          style={{ top: `${44 + i * 9}%` }}
        />
      ))}
    </div>
  );
}

const STAR_SPOTS = [
  [10, 15],
  [24, 30],
  [38, 10],
  [55, 22],
  [70, 12],
  [86, 28],
  [15, 70],
  [32, 84],
  [64, 78],
  [82, 66],
  [48, 90],
  [92, 86],
] as const;

function Stars() {
  return (
    <div aria-hidden className="absolute inset-0">
      {STAR_SPOTS.map(([x, y], i) => (
        <span
          key={i}
          className="absolute size-1 animate-pulse rounded-full bg-white motion-reduce:animate-none"
          style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(i % 4) * 0.3}s` }}
        />
      ))}
    </div>
  );
}
