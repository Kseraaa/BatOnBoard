'use client';

import { PixelIcon, prefersReducedMotion, runScene, SCENE_EASE, useScene } from '@batonboard/ui';
import type { GameClient, GameIntroProps } from '@batonboard/ui';
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ComponentType, ReactNode } from 'react';
import { gameTone } from '@/games';
import { useLocale, useT } from '@/messages';

type Scene = ComponentType<GameIntroProps>;

/** จุดศูนย์กลางของวงที่คลุม/เผยจอ วัดจากขอบบนของจอจริง (overlay เริ่มเหนือจอเท่ากับ bleed) */
const at = (y: string) => `at 50% calc(var(--viewport-bleed) + ${y})`;

const COVER_MS = 420;
const REVEAL_MS = 480;
const STILL_MS = 900;
/** ฉากค้างหรือยาวเกินนี้ = เข้าเกมเลย */
const MAX_MS = 8_000;

interface IntroState {
  /** ฉากของเกมที่โหลดเสร็จก่อนเริ่ม null = ใช้หน้าโหลดกลาง */
  scene: Scene | null;
  /** สีคลุมจอหมดแล้ว เปลี่ยนจากล็อบบี้เป็นหน้าเกมข้างใต้ได้ */
  covered: boolean;
}

/**
 * ตัดสินว่าจะเล่นฉากเปิดเมื่อไหร่: เฉพาะแท็บที่เห็นห้องเปลี่ยนจากล็อบบี้เป็นเริ่มเกมกับตา
 * รีเฟรชหรือเข้ามากลางเกม (สถานะแรกที่เห็นคือกำลังเล่น) และรอบใหม่ในเกมเดิมจึงไม่เล่น
 * ฉากของเกมโหลดไว้ตั้งแต่อยู่ในล็อบบี้ ไม่ทันหรือโหลดไม่สำเร็จ = ใช้หน้าโหลดกลาง ไม่มีใครต้องรอ
 */
export function useGameIntro(
  game: GameClient | undefined,
  status: 'lobby' | 'playing' | undefined,
) {
  const [loaded, setLoaded] = useState<{ id: string; scene: Scene } | null>(null);
  const [lastStatus, setLastStatus] = useState(status);
  const [intro, setIntro] = useState<IntroState | null>(null);

  // ตั้ง state ระหว่าง render (ไม่ใช่ใน effect) หน้าเกมจึงไม่แวบขึ้นมาก่อนฉาก
  if (status !== lastStatus) {
    setLastStatus(status);
    const starting = lastStatus === 'lobby' && status === 'playing' && game && !document.hidden;
    setIntro(
      starting ? { scene: loaded?.id === game.id ? loaded.scene : null, covered: false } : null,
    );
  }

  useEffect(() => {
    if (status !== 'lobby' || !game?.intro) return;
    let cancelled = false;
    game.intro.load().then(
      (module) => {
        if (!cancelled) setLoaded({ id: game.id, scene: module.default });
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [game, status]);

  const onCovered = useCallback(() => setIntro((i) => i && { ...i, covered: true }), []);
  const onFinish = useCallback(() => setIntro(null), []);
  return { intro, onCovered, onFinish };
}

interface GameIntroOverlayProps {
  game: GameClient;
  scene: Scene | null;
  playerCount: number;
  onCovered(): void;
  onFinish(): void;
}

/**
 * โครงของฉากเปิดที่ทุกเกมใช้ร่วมกัน: สีขยายจากปุ่มเริ่มจนคลุมจอ → ฉาก → หุบเป็นวงเผยหน้าเกม
 * แตะ/Esc เพื่อข้าม ฉากพัง ค้าง หรือสลับไปแท็บอื่น = เข้าเกมเลย ลดการเคลื่อนไหว = ไอคอนกับชื่อนิ่ง ๆ
 * ฉากต้องเหมือนกันทุกคน (ไม่ได้รับ view) จึงบอกใบ้บทบาทไม่ได้
 */
export function GameIntroOverlay({
  game,
  scene: Custom,
  playerCount,
  onCovered,
  onFinish,
}: GameIntroOverlayProps) {
  const t = useT();
  const locale = useLocale();
  const root = useRef<HTMLDivElement>(null);
  const fill = useRef<HTMLDivElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const [reduced] = useState(prefersReducedMotion);
  const [stage, setStage] = useState<'cover' | 'scene' | 'reveal'>('cover');

  // อยู่ตรงจอเสมอแม้หน้าเลื่อน (เช่น เปลี่ยนเป็นหน้าเกมแล้วเลื่อนกลับบนสุด)
  useLayoutEffect(() => {
    const follow = () => {
      if (root.current) root.current.style.top = `${window.scrollY}px`;
    };
    follow();
    window.addEventListener('scroll', follow, { passive: true });
    return () => window.removeEventListener('scroll', follow);
  }, []);

  useEffect(() => {
    if (stage === 'scene') return;
    if (reduced) {
      if (stage === 'reveal') return onFinish();
      onCovered();
      return setStage('scene');
    }
    if (stage === 'cover') {
      return runScene(
        ({ move }) =>
          move(
            fill.current,
            [
              { clipPath: `circle(0% ${at('92svh')})` },
              { clipPath: `circle(125% ${at('92svh')})` },
            ],
            COVER_MS,
            { easing: 'ease-in' },
          ),
        () => {
          onCovered();
          setStage('scene');
        },
      );
    }
    return runScene(
      ({ move }) =>
        move(
          root.current,
          [{ clipPath: `circle(125% ${at('36svh')})` }, { clipPath: `circle(0% ${at('36svh')})` }],
          REVEAL_MS,
          { easing: 'cubic-bezier(0.6, 0, 0.3, 1)' },
        ),
      onFinish,
    );
  }, [stage, reduced, onCovered, onFinish]);

  useEffect(() => {
    skip.current?.focus({ preventScroll: true });
    const timer = window.setTimeout(onFinish, MAX_MS);
    const onHidden = () => {
      if (document.hidden) onFinish();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFinish();
    };
    document.addEventListener('visibilitychange', onHidden);
    window.addEventListener('keydown', onKey);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onHidden);
      window.removeEventListener('keydown', onKey);
    };
  }, [onFinish]);

  const onDone = useCallback(() => setStage('reveal'), []);
  const custom = Custom && !reduced ? game.intro : undefined;

  return (
    <div
      ref={root}
      data-testid="game-intro"
      data-scene={reduced ? 'still' : custom ? game.id : 'loading'}
      className="clay-intro"
      style={custom && { color: custom.color }}
      // กดปุ่มเริ่มรัว ๆ ต้องไม่กลายเป็นข้ามฉาก จึงข้ามได้หลังสีคลุมจอแล้ว
      onClick={() => stage !== 'cover' && onFinish()}
    >
      <div
        ref={fill}
        className="absolute inset-0"
        style={{ background: custom?.background ?? 'var(--clay-ground)' }}
      />
      {/* เฉพาะสีที่เลยขอบจอ ส่วนเนื้อหาของฉากอยู่ในจอพอดี */}
      <div className="fixed inset-0">
        {stage !== 'cover' && (
          <div aria-hidden className="absolute inset-0">
            <SceneBoundary onError={onFinish}>
              {reduced ? (
                <StillIntro game={game} onDone={onDone} />
              ) : custom && Custom ? (
                <Custom locale={locale} playerCount={playerCount} onDone={onDone} />
              ) : (
                <LoadingIntro game={game} onDone={onDone} />
              )}
            </SceneBoundary>
          </div>
        )}
        <button
          ref={skip}
          type="button"
          className="absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] mx-auto min-h-12 w-fit px-6 text-sm outline-none focus-visible:underline"
        >
          {t.intro.skip}
        </button>
      </div>
    </div>
  );
}

class SceneBoundary extends Component<{ onError(): void; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override componentDidCatch() {
    this.props.onError();
  }
  override render() {
    return this.state.failed ? null : this.props.children;
  }
}

function GameTile({ game }: { game: GameClient }) {
  return (
    <div
      data-tone={gameTone(game.id)}
      className="clay-tile grid size-42 place-items-center [--tile-radius:2.6rem]"
    >
      <PixelIcon rows={game.icon} className="w-26 overflow-visible" />
    </div>
  );
}

/** หน้าโหลดกลาง: ไอคอนเกมต่อกันทีละช่อง ใช้กับทุกเกมที่ยังไม่มีฉากของตัวเอง */
function LoadingIntro({ game, onDone }: { game: GameClient; onDone(): void }) {
  const t = useT();
  const locale = useLocale();
  const tile = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<'preparing' | 'almost' | 'ready'>('preparing');

  useScene(async ({ wait, move }) => {
    void move(tile.current, [{ transform: 'scale(0.5)' }, { transform: 'none' }], 360, {
      easing: SCENE_EASE.pop,
    });
    const cells = [...(tile.current?.querySelectorAll('rect') ?? [])];
    const delays = cells.map((_, i) => (i / cells.length) * 1_240);
    for (const cell of cells) {
      const [delay = 0] = delays.splice(Math.floor(Math.random() * delays.length), 1);
      void move(
        cell,
        [
          { opacity: 0, transform: 'translateY(-4px) scale(0.2)' },
          { opacity: 1, transform: 'none' },
        ],
        260,
        { delay, easing: SCENE_EASE.pop },
      );
    }
    await move(bar.current, [{ transform: 'scaleX(0.04)' }, { transform: 'scaleX(0.45)' }], 750);
    setStep('almost');
    await move(bar.current, [{ transform: 'scaleX(0.45)' }, { transform: 'scaleX(1)' }], 750);
    setStep('ready');
    await move(
      tile.current,
      [
        { transform: 'none' },
        { transform: 'scale(1.1) rotate(4deg)' },
        { transform: 'rotate(0deg)' },
      ],
      320,
    );
    await wait(100);
  }, onDone);

  return (
    <div className="grid h-full place-content-center justify-items-center gap-4 px-4 text-center">
      <div ref={tile}>
        <GameTile game={game} />
      </div>
      <p className="text-balance text-3xl font-semibold">{game.displayName[locale]}</p>
      <div className="clay-bar">
        <div ref={bar} />
      </div>
      <p>{t.intro[step]}</p>
    </div>
  );
}

/** ลดการเคลื่อนไหว: ไอคอนกับชื่อเกมนิ่ง ๆ ครู่เดียว */
function StillIntro({ game, onDone }: { game: GameClient; onDone(): void }) {
  const locale = useLocale();
  useScene(({ wait }) => wait(STILL_MS), onDone);
  return (
    <div className="grid h-full place-content-center justify-items-center gap-4 px-4 text-center">
      <GameTile game={game} />
      <p className="text-balance text-3xl font-semibold">{game.displayName[locale]}</p>
    </div>
  );
}
