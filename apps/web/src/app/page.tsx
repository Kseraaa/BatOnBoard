'use client';

import { ROOM_CODE_LENGTH } from '@batonboard/protocol';
import { Button, buttonVariants, Card, cn, Input, PixelIcon } from '@batonboard/ui';
import type { GameClient, GameMode } from '@batonboard/ui';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ClayShell } from '@/components/clay-shell';
import { ThemeToggle } from '@/components/theme';
import { gameClients, gameTone } from '@/games';
import { useLocale, useT } from '@/messages';

const SOON = [
  '..#####..',
  '.##...##.',
  '.##...##.',
  '.....##..',
  '....##...',
  '...##....',
  '...##....',
  '.........',
  '...##....',
  '...##....',
];

/** ตารางมี 4 คอลัมน์ตั้งแต่จอแท็บเล็ต เติมช่อง "เร็ว ๆ นี้" ให้เต็มแถว */
const GRID_COLUMNS = 4;

/** หน้าหลัก: แนะนำแพลตฟอร์ม + ตารางเกมแยกตามวิธีสื่อสาร → ไปเลือกเกม หรือเข้าห้องด้วยรหัส */
export default function LandingPage() {
  const t = useT();
  const locale = useLocale();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  // ปุ่มกดได้หลัง hydrate เท่านั้น — มือถือช้า ๆ กดก่อน JS พร้อมแล้วปุ่มจะเงียบ
  const [ready, setReady] = useState(false);

  useEffect(() => setReady(true), []);

  // ชื่อเล่นถามที่หน้าห้อง (/r/<code>) อยู่แล้ว ที่นี่จึงรับแค่รหัส
  function join(e: FormEvent) {
    e.preventDefault();
    const normalized = code.trim().toUpperCase();
    if (normalized.length !== ROOM_CODE_LENGTH) return setError(t.home.codeInvalid);
    router.push(`/r/${normalized}`);
  }

  const sections = (
    [
      { mode: 'in-app', title: t.landing.inAppTitle, body: t.landing.inAppBody },
      { mode: 'together', title: t.landing.togetherTitle, body: t.landing.togetherBody },
    ] satisfies { mode: GameMode; title: string; body: string }[]
  )
    .map((s) => ({ ...s, games: gameClients.filter((g) => g.mode === s.mode) }))
    // หมวดที่มีเกมขึ้นก่อน
    .sort((a, b) => b.games.length - a.games.length);

  return (
    <ClayShell flow>
      <div className="mx-auto max-w-5xl px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8">
        <header className="flex items-center justify-between gap-4 py-4">
          <Link href="/" className="flex items-center gap-2.5 text-lg font-semibold">
            {/* มาสคอต (ชื่อเว็บอยู่ข้าง ๆ แล้ว จึงไม่ต้องมี alt) */}
            <img
              src="/brand/logo.webp"
              alt=""
              width={64}
              height={64}
              // มุมมนนิดเดียว จะได้เห็นทั้งภาพ
              className="clay-tile size-16 [--tile-radius:0.625rem]"
            />
            {t.appName}
          </Link>
          <div className="flex items-center gap-3">
            {/* จอแคบมากไม่มีที่พอ ช่องใส่รหัสอยู่ในหน้านี้อยู่แล้ว */}
            <a
              href="#join"
              className="hidden py-2 text-sm underline underline-offset-4 min-[380px]:inline"
            >
              {t.landing.haveCode}
            </a>
            <ThemeToggle />
          </div>
        </header>

        <div className="grid gap-4 pb-10 pt-2 md:grid-cols-5">
          <Card className="flex flex-col items-start gap-4 p-6 sm:p-8 md:col-span-3 md:justify-center">
            <h1 className="text-balance text-3xl font-semibold leading-snug sm:text-4xl sm:leading-snug">
              {t.tagline}
            </h1>
            <p className="max-w-prose text-muted-foreground">{t.landing.aboutBody}</p>
            <a
              href="#games"
              data-slot="button"
              data-variant="default"
              className={cn(buttonVariants({ size: 'lg' }), 'w-full sm:w-auto sm:px-12')}
            >
              {t.landing.play}
            </a>
          </Card>

          <div className="flex flex-col gap-4 md:col-span-2">
            <Card className="p-5">
              <form id="join" className="scroll-mt-8" onSubmit={join}>
                <label htmlFor="join-code" className="font-semibold">
                  {t.home.joinTitle}
                </label>
                <div className="mt-2 flex gap-2">
                  <Input
                    id="join-code"
                    value={code}
                    maxLength={ROOM_CODE_LENGTH}
                    placeholder={t.home.codePlaceholder}
                    aria-label={t.home.codePlaceholder}
                    autoCapitalize="characters"
                    autoComplete="off"
                    className="min-w-0 font-mono uppercase tracking-widest placeholder:font-sans placeholder:normal-case placeholder:tracking-normal"
                    onChange={(e) => setCode(e.target.value)}
                  />
                  <Button type="submit" variant="secondary" className="shrink-0" disabled={!ready}>
                    {t.home.join}
                  </Button>
                </div>
                {error && (
                  <p role="alert" className="mt-2 text-sm font-semibold text-destructive">
                    {error}
                  </p>
                )}
              </form>
            </Card>
            <Card className="flex-1 p-5">
              <h2 className="font-semibold">{t.landing.howTitle}</h2>
              <ol className="mt-2 space-y-2 text-sm">
                {[t.landing.step1, t.landing.step2, t.landing.step3].map((step, i) => (
                  <li key={step} className="flex gap-2">
                    <span className="font-semibold">{i + 1}.</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </Card>
          </div>
        </div>

        {sections.map((s, i) => (
          <section
            key={s.mode}
            // ปุ่ม "เล่นเลย!" เลื่อนลงมาที่ตารางเกม (เลือกเกมที่นี่ที่เดียว)
            id={i === 0 ? 'games' : undefined}
            className="scroll-mt-4 pb-10"
            aria-labelledby={`mode-${s.mode}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 pb-4">
              <h2 id={`mode-${s.mode}`} className="text-xl font-semibold">
                {s.title}
              </h2>
              <span className="text-sm text-muted-foreground">
                {t.landing.gameCount(s.games.length)}
              </span>
              <p className="w-full text-sm text-muted-foreground">{s.body}</p>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
              {s.games.map((g) => (
                <GameTile
                  key={g.id}
                  game={g}
                  name={g.displayName[locale]}
                  players={t.home.players(g.minPlayers, g.maxPlayers)}
                />
              ))}
              {Array.from({ length: placeholders(s.games.length) }, (_, i) => (
                <div
                  key={i}
                  className="flex aspect-square flex-col items-center rounded-[1.75rem] border-2 border-dashed border-border p-4 text-muted-foreground"
                >
                  <div className="grid w-full flex-1 place-items-center">
                    <PixelIcon rows={SOON} className="w-1/4 max-w-16 opacity-40" />
                  </div>
                  <span className="text-sm">{t.landing.comingSoon}</span>
                </div>
              ))}
            </div>
          </section>
        ))}

        <footer className="py-6 text-center text-sm text-muted-foreground">
          {t.landing.footer(new Date().getFullYear())}
        </footer>
      </div>
    </ClayShell>
  );
}

function placeholders(count: number): number {
  const total = Math.max(GRID_COLUMNS, Math.ceil(count / GRID_COLUMNS) * GRID_COLUMNS);
  return total - count;
}

function GameTile({ game, name, players }: { game: GameClient; name: string; players: string }) {
  return (
    <Link
      href={`/play/${game.id}`}
      data-tone={gameTone(game.id)}
      className="clay-tile flex aspect-square flex-col items-center p-4 text-center"
    >
      <div className="grid w-full flex-1 place-items-center">
        <PixelIcon rows={game.icon} className="w-2/5 max-w-24" />
      </div>
      <span className="font-semibold">{name}</span>
      <span className="text-sm">{players}</span>
    </Link>
  );
}
