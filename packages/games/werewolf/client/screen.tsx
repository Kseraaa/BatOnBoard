'use client';

import {
  Badge,
  Button,
  Card,
  CardBack,
  CardFace,
  CardTitle,
  cn,
  Countdown,
  FlipCard,
  HoldToReveal,
  PixelAvatar,
  PixelIcon,
  prefersReducedMotion,
} from '@batonboard/ui';
import type { GameScreenProps, Locale, PlayerInfo } from '@batonboard/ui';
import { useEffect, useRef, useState } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import type { PlayerId } from '@batonboard/engine';
import { balanceOf, ROLE_IDS, ROLES } from '../rules/roles';
import type { RoleId } from '../rules/roles';
import type {
  GameEvent,
  Inspection,
  Prompt,
  VoteRound,
  WerewolfAction,
  WerewolfView,
} from '../rules/types';
import { WEREWOLF_ICON } from './icon';
import { aliveIds, champions, latestNews, standings, tally } from './logic';
import { ROLE_EMOJI, werewolfMessages } from './messages';
import type { WerewolfMessages } from './messages';
import { Announcer } from './announcer';
import { Balance } from './settings';
import { skyFor, useSkyTheme } from './sky-theme';

interface Ctx {
  view: WerewolfView;
  m: WerewolfMessages;
  locale: Locale;
  nameOf(id: string): string;
  send(action: WerewolfAction): Promise<boolean>;
  busy: boolean;
  /** host หรือผู้ดำเนินเกม: กดเริ่มโหวตและเกมใหม่ได้ */
  canControl: boolean;
}

/** ระยะห่างระหว่างการพลิกไพ่แต่ละใบ (บัตรโหวต / เฉลยบทบาท) */
const FLIP_STEP_MS = 380;

const emblem = <PixelIcon rows={WEREWOLF_ICON} className="size-full" />;

export function WerewolfScreen(props: GameScreenProps) {
  // view มาจาก server ของเราเอง (playerView ของ werewolf) จึงแปลง type ตรง ๆ ได้
  const view = props.view as WerewolfView;
  const m = werewolfMessages[props.locale];
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // เกมใหม่ — เลื่อนกลับบนสุดให้เห็นไพ่บทบาท
  const seenRound = useRef(view.round);
  useEffect(() => {
    if (seenRound.current !== view.round) window.scrollTo(0, 0);
    seenRound.current = view.round;
  }, [view.round]);

  // ทั้งหน้าเปลี่ยนเป็นฟ้ากลางคืน/กลางวันตามช่วงของเกม
  useSkyTheme(skyFor(view.phase));

  const nameOf = (id: string) => props.players.find((p) => p.id === id)?.name ?? '?';

  async function send(action: WerewolfAction): Promise<boolean> {
    setBusy(true);
    setError(null);
    const code = await props.sendAction(action);
    setBusy(false);
    if (code === null) return true;
    setError((m.errors as Record<string, string>)[code] ?? props.platformError(code));
    return false;
  }

  const ctx: Ctx = {
    view,
    m,
    locale: props.locale,
    nameOf,
    send,
    busy,
    canControl: props.hostId === view.me || view.you.role === 'moderator',
  };
  const you = view.you;
  const ghost = you.role !== 'spectator' && you.role !== 'moderator' && !you.alive;

  return (
    <div data-phase={view.phase} data-sky={skyFor(view.phase)}>
      <div className="relative flex flex-col gap-4">
        <Sky ctx={ctx} serverOffset={props.serverOffset} />
        {ghost && view.phase !== 'over' && (
          <p className="rounded-xl bg-muted px-3 py-2 text-center text-sm" data-testid="ghost">
            👻 {m.ghost}
          </p>
        )}
        {view.silenced === view.me && view.phase !== 'over' && view.phase !== 'night' && (
          <p
            className="rounded-xl bg-destructive/15 px-3 py-2 text-center text-sm font-semibold text-destructive"
            data-testid="silenced"
          >
            {m.vote.silenced}
          </p>
        )}
        {view.banished === view.me && view.phase !== 'over' && view.phase !== 'night' && (
          <p
            className="rounded-xl bg-destructive/15 px-3 py-2 text-center text-sm font-semibold text-destructive"
            data-testid="banished"
          >
            {m.vote.banished}
          </p>
        )}
        <Announcer view={view} m={m} nameOf={nameOf} />

        {view.phase === 'over' ? (
          <Reveal ctx={ctx} />
        ) : (
          <>
            {you.role === 'moderator' ? <ModeratorPanel ctx={ctx} /> : <RoleCard ctx={ctx} />}
            <News ctx={ctx} />
            {view.phase === 'night' && <NightPanel ctx={ctx} />}
            {view.phase === 'hunter' && <HunterPanel ctx={ctx} />}
            {view.phase === 'day' && <StartVote ctx={ctx} />}
            {view.phase === 'voting' && <VotePanel ctx={ctx} />}
            {view.phase === 'voting' && view.voteRounds.at(-1) && (
              <VoteResults
                ctx={ctx}
                round={view.voteRounds.at(-1) as VoteRound}
                index={view.voteRounds.length}
              />
            )}
            {view.phase === 'defense' && <DefensePanel ctx={ctx} />}
            {view.phase === 'trial' && <TrialPanel ctx={ctx} />}
            {(view.phase === 'defense' || view.phase === 'trial') && view.voteRounds.at(-1) && (
              <VoteResults
                ctx={ctx}
                round={view.voteRounds.at(-1) as VoteRound}
                index={view.voteRounds.length}
              />
            )}
            <PlayerList ctx={ctx} players={props.players} />
            <DeckPanel ctx={ctx} />
            <Log ctx={ctx} />
          </>
        )}

        {error && (
          <p role="alert" className="text-center text-sm font-semibold text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}

// ---------- ส่วนประกอบทั่วไป ----------

function Panel({
  label,
  tone = 'border-border',
  className,
  children,
  ...props
}: {
  label: ReactNode;
  tone?: string;
  children: ReactNode;
} & HTMLAttributes<HTMLElement>) {
  return (
    <section className="relative pt-5" {...props}>
      <span
        className={cn(
          'absolute left-4 top-0 z-10 h-6 max-w-[80%] truncate rounded-t-lg border border-b-0 bg-card px-3 pt-0.5 text-xs font-semibold text-muted-foreground',
          tone,
        )}
      >
        {label}
      </span>
      <Card className={cn(tone, className)}>{children}</Card>
    </section>
  );
}

function Confirm({
  ctx,
  text,
  onConfirm,
  onCancel,
}: {
  ctx: Ctx;
  text: string;
  onConfirm(): void;
  onCancel(): void;
}) {
  return (
    <div className="mt-3 rounded-xl bg-muted p-3">
      <p className="mb-2 font-semibold">{text}</p>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={ctx.busy} onClick={onConfirm}>
          {ctx.m.confirm}
        </Button>
        <Button variant="outline" onClick={onCancel}>
          {ctx.m.cancel}
        </Button>
      </div>
    </div>
  );
}

/** ตารางปุ่มรายชื่อสำหรับเลือกเป้า */
function TargetGrid({
  ctx,
  ids,
  selected = [],
  marks = {},
  onPick,
}: {
  ctx: Ctx;
  ids: PlayerId[];
  selected?: PlayerId[];
  /** ข้อความเล็กใต้ชื่อ เช่น เพื่อนหมาป่าเลือกคนนี้ */
  marks?: Record<PlayerId, string>;
  onPick(id: PlayerId): void;
}) {
  return (
    <ul className="grid grid-cols-2 gap-2">
      {ids.map((id) => {
        const on = selected.includes(id);
        return (
          <li key={id}>
            <button
              type="button"
              disabled={ctx.busy}
              aria-pressed={on}
              onClick={() => onPick(id)}
              className={cn(
                'flex min-h-14 w-full items-center gap-2 rounded-xl border bg-card px-2 py-2 text-left font-semibold transition-colors hover:border-primary hover:bg-primary/5 disabled:opacity-50',
                on ? 'border-primary bg-primary/10 ring-2 ring-primary/40' : 'border-border',
              )}
            >
              <PixelAvatar name={ctx.nameOf(id)} className="size-8 shrink-0" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {ctx.nameOf(id)}
                  {id === ctx.view.me && (
                    <span className="ml-1 text-xs text-muted-foreground">({ctx.m.you})</span>
                  )}
                </span>
                {marks[id] && (
                  <span className="block truncate text-xs font-normal text-primary">
                    {marks[id]}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function RoleBadge({ ctx, role }: { ctx: Ctx; role: RoleId }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold',
        ROLES[role].team === 'wolves'
          ? 'bg-destructive/15 text-destructive'
          : ROLES[role].team === 'tanner'
            ? 'bg-muted text-foreground'
            : 'bg-success/15 text-success',
      )}
      data-role={role}
    >
      <span aria-hidden>{ROLE_EMOJI[role]}</span>
      {ctx.m.roles[role].name}
    </span>
  );
}

// ---------- ท้องฟ้า ----------

const STARS = [
  [8, 18],
  [17, 52],
  [26, 28],
  [35, 70],
  [44, 14],
  [52, 46],
  [60, 24],
  [12, 78],
  [70, 60],
  [80, 20],
  [88, 44],
  [93, 74],
] as const;

/** หัวจอ: ท้องฟ้าเปลี่ยนตามช่วง พระจันทร์ขึ้นตอนกลางคืน พระอาทิตย์ขึ้นตอนกลางวัน */
function Sky({ ctx, serverOffset }: { ctx: Ctx; serverOffset: number }) {
  const { view, m } = ctx;
  const night = view.phase === 'night';
  const dusk = view.phase === 'hunter' || view.phase === 'over';
  return (
    <header
      className="relative isolate overflow-hidden rounded-2xl px-4 py-4 text-white shadow-lg"
      data-testid="sky"
    >
      {/* ชั้นสีท้องฟ้าซ้อนกัน เปลี่ยนด้วย opacity ให้ค่อย ๆ จางเข้าหากัน */}
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-[linear-gradient(170deg,oklch(0.62_0.12_230),oklch(0.78_0.11_75))]"
      />
      <div
        aria-hidden
        className={cn(
          'absolute inset-0 -z-10 bg-[linear-gradient(170deg,oklch(0.35_0.1_300),oklch(0.62_0.16_35))] transition-opacity duration-1000 motion-reduce:transition-none',
          dusk ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div
        aria-hidden
        className={cn(
          'absolute inset-0 -z-10 bg-[linear-gradient(170deg,oklch(0.16_0.05_270),oklch(0.28_0.08_265))] transition-opacity duration-1000 motion-reduce:transition-none',
          night ? 'opacity-100' : 'opacity-0',
        )}
      >
        {STARS.map(([x, y], i) => (
          <span
            key={i}
            className="absolute size-0.5 animate-pulse rounded-full bg-white motion-reduce:animate-none"
            style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${(i % 5) * 0.4}s` }}
          />
        ))}
      </div>
      {/* พระจันทร์ / พระอาทิตย์ */}
      <span
        aria-hidden
        className={cn(
          'absolute right-5 top-3 -z-10 size-14 rounded-full bg-[oklch(0.95_0.05_90)] shadow-[0_0_40px_10px_oklch(0.95_0.05_90/0.35)] transition-transform duration-1000 ease-out motion-reduce:transition-none',
          night ? 'translate-y-0' : 'translate-y-28',
        )}
      >
        <span className="absolute left-3 top-4 size-2.5 rounded-full bg-black/10" />
        <span className="absolute bottom-3 right-4 size-3.5 rounded-full bg-black/10" />
      </span>
      <span
        aria-hidden
        className={cn(
          'absolute right-6 top-4 -z-10 size-12 rounded-full bg-[oklch(0.9_0.15_85)] shadow-[0_0_50px_14px_oklch(0.9_0.15_85/0.45)] transition-transform duration-1000 ease-out motion-reduce:transition-none',
          night ? 'translate-y-28' : dusk ? 'translate-y-10' : 'translate-y-0',
        )}
      />

      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0 [text-shadow:0_1px_6px_rgb(0_0_0/0.45)]">
          <p className="text-[0.7rem] font-semibold uppercase tracking-[0.25em] opacity-80">
            <span data-testid="round">{m.round(view.round, view.rounds)}</span>
          </p>
          <p className="text-2xl font-black leading-tight" data-testid="day-label">
            {view.phase === 'night' ? m.night(view.day) : m.day(view.day)}
          </p>
          <span className="mt-1 inline-block -rotate-2 rounded-md border-2 border-white/80 px-2 py-0.5 text-sm font-bold">
            {m.phase[view.phase]}
          </span>
          {view.nightProgress && (
            <p className="mt-1 text-xs opacity-90" data-testid="night-progress">
              {m.sky.night} · {m.sky.progress(view.nightProgress.acted, view.nightProgress.total)}
            </p>
          )}
        </div>
        {view.phase !== 'over' && (
          <Countdown
            deadline={view.deadline}
            serverOffset={serverOffset}
            warnBelowMs={view.phase === 'day' ? 30_000 : 10_000}
            className="rounded-lg bg-black/25 px-2 [text-shadow:0_0_14px_currentColor]"
          />
        )}
      </div>
    </header>
  );
}

// ---------- ไพ่บทบาท ----------

function RoleCard({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const you = view.you;
  if (you.role === 'spectator') {
    return <Card className="text-center text-muted-foreground">{m.card.spectator}</Card>;
  }
  if (you.role === 'moderator') return null;
  const role = you.role;
  const text = m.roles[role];
  // หมาป่าเห็นฝูง คนทรยศเห็นหมาป่า (มาจาก role ใน players ที่ server ส่งให้)
  const wolves = view.players
    .filter((p) => p.id !== view.me && p.role === 'werewolf')
    .map((p) => ctx.nameOf(p.id));
  return (
    <HoldToReveal
      hint={m.card.hint}
      backLabel={m.card.back}
      emblem={emblem}
      showLabel={m.card.show}
      hideLabel={m.card.hide}
    >
      <div className="space-y-2" data-testid="role-card" data-role={role}>
        <p aria-hidden className="text-6xl leading-none">
          {ROLE_EMOJI[role]}
        </p>
        <p
          data-testid="role-name"
          className={cn(
            'text-2xl font-black',
            you.team === 'wolves' ? 'text-destructive' : 'text-foreground',
          )}
        >
          {text.name}
        </p>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {m.teams[you.team]}
        </p>
        <p className="text-sm leading-snug">{text.help}</p>
        {(role === 'werewolf' || role === 'minion') && wolves.length > 0 && (
          <p className="rounded-lg bg-destructive/10 px-2 py-1 text-sm" data-testid="pack">
            {role === 'werewolf' ? m.card.pack : m.card.wolvesAre}: <b>{wolves.join(', ')}</b>
          </p>
        )}
        {you.lovers && (
          <p className="rounded-lg bg-primary/10 px-2 py-1 text-sm" data-testid="lovers">
            {m.card.lovers}: <b>{you.lovers.map(ctx.nameOf).join(' 💘 ')}</b>
          </p>
        )}
      </div>
    </HoldToReveal>
  );
}

// ---------- กลางคืน ----------

function NightPanel({ ctx }: { ctx: Ctx }) {
  const you = ctx.view.you;
  if (you.role === 'spectator' || you.role === 'moderator') return null;
  const prompt = you.prompt;
  if (!prompt) return null;
  switch (prompt.kind) {
    case 'cupid':
      return <CupidPanel ctx={ctx} prompt={prompt} />;
    case 'witch':
      return <WitchPanel ctx={ctx} prompt={prompt} />;
    case 'night':
      return <ActPanel ctx={ctx} prompt={prompt} />;
    default:
      return null;
  }
}

/** ผลการส่องเป็นข้อความ (ผู้หยั่งรู้ ศิษย์ ญาณทิพย์ เทพผู้รู้แจ้ง นางปีศาจ) */
function inspectionText(ctx: Ctx, i: Inspection): string {
  const n = ctx.m.nightPanel;
  const name = ctx.nameOf(i.target);
  switch (i.kind) {
    case 'wolf':
      return n.seerResult(name, i.yes);
    case 'special':
      return n.auraResult(name, i.yes);
    case 'role':
      return n.mysticResult(
        name,
        i.role ? `${ROLE_EMOJI[i.role]} ${ctx.m.roles[i.role].name}` : '?',
      );
    case 'seer':
      return n.sorceryResult(name, i.yes);
  }
}

/** ผลที่ควรเตือน (เจอหมาป่า / เจอผู้หยั่งรู้) */
const alarming = (i: Inspection) => (i.kind === 'wolf' || i.kind === 'seer') && i.yes;

function ActPanel({ ctx, prompt }: { ctx: Ctx; prompt: Extract<Prompt, { kind: 'night' }> }) {
  const { view, m } = ctx;
  const you = view.you;
  const [choice, setChoice] = useState<PlayerId | 'skip' | null>(null);
  const n = m.nightPanel;
  if (you.role === 'spectator' || you.role === 'moderator') return null;
  const tonight = you.inspections.filter((i) => i.day === view.day);
  // ฝูงป่วย (กัดผู้ป่วยติดเชื้อ) หรือลูกหมาป่าตาย — บอกเฉพาะหมาป่า
  const wolfNote =
    you.pack === null
      ? null
      : prompt.action === 'dream' && ROLES[you.role].night === 'kill'
        ? n.sick
        : view.players.some((p) => p.role === 'wolfcub' && !p.alive)
          ? n.rage
          : null;
  const packMarks = Object.fromEntries(
    (you.pack ?? [])
      .filter((w) => w.id !== view.me && w.acted && w.target)
      .map((w) => [w.target as PlayerId, `🐺 ${ctx.nameOf(w.id)}`]),
  );

  return (
    <Panel
      label={view.phase === 'night' ? m.night(view.day) : ''}
      tone="border-primary"
      data-testid="night-panel"
    >
      {prompt.acted && !prompt.canChange ? (
        <div className="space-y-2 text-center">
          <p className="text-lg font-semibold" data-testid="night-done">
            🌙 {n.done}
          </p>
          <p className="text-sm text-muted-foreground">
            {prompt.chosen ? n.chose(ctx.nameOf(prompt.chosen)) : n.skipped}
          </p>
          {tonight.map((i) => (
            <p
              key={i.target}
              data-testid="seer-result"
              data-kind={i.kind}
              className={cn(
                'rounded-xl px-3 py-2 text-lg font-bold animate-stamp motion-reduce:animate-none',
                alarming(i) ? 'bg-destructive/15 text-destructive' : 'bg-success/15 text-success',
              )}
            >
              🔮 {inspectionText(ctx, i)}
            </p>
          ))}
        </div>
      ) : (
        <>
          {wolfNote && (
            <p className="mb-2 rounded-xl bg-destructive/15 px-3 py-2 text-sm font-semibold text-destructive">
              {wolfNote}
            </p>
          )}
          {prompt.canChange && (
            <p
              className="mb-2 rounded-xl bg-primary/15 px-3 py-2 text-sm font-semibold"
              data-testid="pack-disagree"
            >
              {(you.pack ?? []).every((w) => w.acted) ? n.packDisagree : n.packWaitFor}
              {prompt.chosen !== undefined && (
                <span className="mt-1 block text-xs font-normal text-muted-foreground">
                  {prompt.chosen ? n.chose(ctx.nameOf(prompt.chosen)) : n.skipped}
                </span>
              )}
            </p>
          )}
          <CardTitle className="mb-1">{n.titles[prompt.action]}</CardTitle>
          <p className="mb-3 text-xs text-muted-foreground">{n.helps[prompt.action]}</p>
          {choice ? (
            <Confirm
              ctx={ctx}
              text={
                choice === 'skip' ? n.skipConfirm : n.confirms[prompt.action](ctx.nameOf(choice))
              }
              onConfirm={() => {
                setChoice(null);
                void ctx.send({ type: 'NIGHT', target: choice === 'skip' ? null : choice });
              }}
              onCancel={() => setChoice(null)}
            />
          ) : (
            <>
              <TargetGrid ctx={ctx} ids={prompt.targets} marks={packMarks} onPick={setChoice} />
              <Button
                block
                variant="ghost"
                className="mt-2"
                disabled={ctx.busy}
                onClick={() => setChoice('skip')}
              >
                {n.skip}
              </Button>
            </>
          )}
        </>
      )}
      {you.pack && <PackStatus ctx={ctx} pack={you.pack} />}
      {you.inspections.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold">{n.inspections}</summary>
          <ul className="mt-2 space-y-1">
            {you.inspections.map((i) => (
              <li key={`${i.day}-${i.target}`} className="flex justify-between gap-2">
                <span>{m.night(i.day)}</span>
                <span className={alarming(i) ? 'text-destructive' : 'text-success'}>
                  {inspectionText(ctx, i)}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function PackStatus({
  ctx,
  pack,
}: {
  ctx: Ctx;
  pack: { id: PlayerId; acted: boolean; target: PlayerId | null }[];
}) {
  const n = ctx.m.nightPanel;
  return (
    <div className="mt-3 rounded-xl bg-destructive/10 p-2 text-sm" data-testid="pack-status">
      <p className="mb-1 font-semibold">🐺 {n.pack}</p>
      <ul className="space-y-0.5">
        {pack.map((w) => (
          <li key={w.id} className="flex justify-between gap-2">
            <span className="truncate">{ctx.nameOf(w.id)}</span>
            <span className="text-muted-foreground">
              {!w.acted ? n.packWaiting : w.target ? ctx.nameOf(w.target) : n.packSkip}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function CupidPanel({ ctx, prompt }: { ctx: Ctx; prompt: Extract<Prompt, { kind: 'cupid' }> }) {
  const n = ctx.m.nightPanel;
  const [picked, setPicked] = useState<PlayerId[]>([]);
  const [asking, setAsking] = useState(false);
  if (prompt.chosen) {
    return (
      <Panel label="💘" tone="border-primary" data-testid="night-panel">
        <p className="text-center text-lg font-semibold" data-testid="night-done">
          {n.cupidDone(ctx.nameOf(prompt.chosen[0]), ctx.nameOf(prompt.chosen[1]))}
        </p>
        <p className="mt-1 text-center text-sm text-muted-foreground">🌙 {n.done}</p>
      </Panel>
    );
  }
  const [a, b] = picked;
  return (
    <Panel label="💘" tone="border-primary" data-testid="night-panel">
      <CardTitle className="mb-1">{n.cupidTitle}</CardTitle>
      <p className="mb-3 text-xs text-muted-foreground">{n.cupidHelp}</p>
      {asking && a && b ? (
        <Confirm
          ctx={ctx}
          text={n.cupidConfirm(ctx.nameOf(a), ctx.nameOf(b))}
          onConfirm={() => {
            setAsking(false);
            void ctx.send({ type: 'CUPID', a, b });
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <>
          <TargetGrid
            ctx={ctx}
            ids={prompt.targets}
            selected={picked}
            onPick={(id) =>
              setPicked((cur) =>
                cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id].slice(-2),
              )
            }
          />
          <Button
            block
            className="mt-3"
            disabled={picked.length !== 2 || ctx.busy}
            onClick={() => setAsking(true)}
          >
            💘 {ctx.m.confirm}
          </Button>
        </>
      )}
    </Panel>
  );
}

function WitchPanel({ ctx, prompt }: { ctx: Ctx; prompt: Extract<Prompt, { kind: 'witch' }> }) {
  const n = ctx.m.nightPanel;
  const [save, setSave] = useState(false);
  const [poison, setPoison] = useState<PlayerId | null>(null);
  return (
    <Panel label="🧪" tone="border-primary" data-testid="witch-panel">
      <CardTitle className="mb-1">{n.witchTitle}</CardTitle>
      <p className="mb-3 text-lg font-bold" data-testid="witch-victim">
        {prompt.victim ? n.witchVictim(ctx.nameOf(prompt.victim)) : n.witchNoVictim}
      </p>
      {prompt.victim && (
        <Button
          block
          variant={save ? 'default' : 'outline'}
          aria-pressed={save}
          disabled={!prompt.canSave}
          onClick={() => setSave((s) => !s)}
        >
          💚 {n.witchSave}
          {!prompt.canSave && ` (${n.witchUsed})`}
        </Button>
      )}
      <p className="mb-2 mt-4 text-sm font-semibold">
        ☠️ {n.witchPoison}
        {!prompt.canPoison && ` (${n.witchUsed})`}
      </p>
      {prompt.canPoison && (
        <>
          <TargetGrid
            ctx={ctx}
            ids={prompt.targets}
            selected={poison ? [poison] : []}
            onPick={(id) => setPoison((p) => (p === id ? null : id))}
          />
          {poison && (
            <Button block variant="ghost" className="mt-2" onClick={() => setPoison(null)}>
              {n.witchNoPoison}
            </Button>
          )}
        </>
      )}
      <Button
        block
        size="lg"
        className="mt-4"
        disabled={ctx.busy}
        onClick={() => void ctx.send({ type: 'WITCH', save, poison })}
      >
        {n.witchDone}
      </Button>
    </Panel>
  );
}

function HunterPanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const you = view.you;
  const [target, setTarget] = useState<PlayerId | 'none' | null>(null);
  const prompt = you.role !== 'spectator' && you.role !== 'moderator' ? you.prompt : null;
  if (!prompt || prompt.kind !== 'hunter') {
    return (
      <Panel label="🏹" tone="border-destructive" data-testid="hunter-panel">
        <p className="animate-pulse text-center text-lg font-semibold motion-reduce:animate-none">
          {m.hunter.aiming(ctx.nameOf(view.hunter ?? ''))}
        </p>
      </Panel>
    );
  }
  return (
    <Panel label="🏹" tone="border-destructive" data-testid="hunter-panel">
      <CardTitle className="mb-1">{m.hunter.title}</CardTitle>
      <p className="mb-3 text-xs text-muted-foreground">{m.hunter.help}</p>
      {target ? (
        <Confirm
          ctx={ctx}
          text={target === 'none' ? m.hunter.none : m.hunter.confirm(ctx.nameOf(target))}
          onConfirm={() => {
            setTarget(null);
            void ctx.send({ type: 'SHOOT', target: target === 'none' ? null : target });
          }}
          onCancel={() => setTarget(null)}
        />
      ) : (
        <>
          <TargetGrid ctx={ctx} ids={prompt.targets} onPick={setTarget} />
          <Button block variant="ghost" className="mt-2" onClick={() => setTarget('none')}>
            {m.hunter.none}
          </Button>
        </>
      )}
    </Panel>
  );
}

// ---------- ข่าว ----------

function eventText(ctx: Ctx, e: GameEvent): string {
  const { m, nameOf } = ctx;
  switch (e.type) {
    case 'dawn':
      return e.died.length === 0
        ? m.news.nobody
        : `${m.news.died}: ${e.died.map(nameOf).join(', ')}`;
    case 'silenced':
      return m.news.silenced(nameOf(e.target));
    case 'nominated':
      return e.target ? m.news.nominated(nameOf(e.target)) : m.news.noNominee;
    case 'lynch':
      return `${m.news.lynched(nameOf(e.target))} ${m.news.tally(e.yes, e.total)}`;
    case 'spared':
      return `${m.news.spared(nameOf(e.target))} ${m.news.tally(e.yes, e.total)}`;
    case 'prince':
      return m.news.prince(nameOf(e.target));
    case 'shot':
      return e.target ? m.news.shot(nameOf(e.by), nameOf(e.target)) : m.news.shotNone(nameOf(e.by));
    case 'heartbreak':
      return m.news.heartbreak(nameOf(e.target));
    case 'left':
      return m.news.left(nameOf(e.target));
    case 'banished':
      return m.news.banished(nameOf(e.target));
    case 'blessed':
      return m.news.blessed(nameOf(e.target));
  }
}

/** ข่าวล่าสุด — เช้ามาเปิดไพ่คนที่ตายเมื่อคืน */
function News({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const news = latestNews(view);
  if (news.length === 0) return null;
  const dawn = news.find((e): e is Extract<GameEvent, { type: 'dawn' }> => e.type === 'dawn');
  const rest = news.filter((e) => e.type !== 'dawn');
  return (
    <Panel
      label={dawn ? m.news.morning(dawn.day) : m.news.title}
      tone="border-primary/60"
      data-testid="news"
    >
      {dawn &&
        (dawn.died.length === 0 ? (
          <p className="text-center text-lg font-semibold">{m.news.nobody}</p>
        ) : (
          <>
            <p className="mb-2 text-center font-semibold">{m.news.died}</p>
            <DeathCards key={`${dawn.day}`} ctx={ctx} ids={dawn.died} />
          </>
        ))}
      {rest.length > 0 && (
        <ul className={cn('space-y-1 text-center', dawn && 'mt-3')}>
          {rest.map((e, i) => (
            <li key={i} className="font-semibold animate-rise motion-reduce:animate-none">
              {eventText(ctx, e)}
            </li>
          ))}
        </ul>
      )}
      {view.lastTrial && view.phase !== 'trial' && <TrialBallots ctx={ctx} />}
    </Panel>
  );
}

/** ไพ่คนที่ตาย พลิกทีละใบ — บอกบทบาทเฉพาะตอนจบเกม */
function DeathCards({ ctx, ids }: { ctx: Ctx; ids: PlayerId[] }) {
  const shown = useStagger(ids.length, 600);
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {ids.map((id, i) => {
        // ไม่เปิดบทบาทคนตายจนจบเกม (ผู้ดำเนินเกมก็ไม่โชว์ตรงนี้ เผื่อจอมีคนอื่นเห็น)
        const role =
          ctx.view.phase === 'over'
            ? (ctx.view.players.find((p) => p.id === id)?.role ?? null)
            : null;
        return (
          <div key={id} className="w-24 drop-shadow-md" data-testid="death-card">
            <FlipCard
              flipped={i < shown}
              className="aspect-[5/7]"
              back={<CardBack emblem={emblem} />}
              front={
                <CardFace>
                  <div className="flex flex-col items-center gap-1">
                    <span aria-hidden className="text-3xl leading-none">
                      {role ? ROLE_EMOJI[role] : '🪦'}
                    </span>
                    <span className="w-full truncate text-xs font-bold">{ctx.nameOf(id)}</span>
                    {role && (
                      <span className="w-full truncate text-[0.65rem] text-muted-foreground">
                        {ctx.m.roles[role].name}
                      </span>
                    )}
                  </div>
                </CardFace>
              }
            />
          </div>
        );
      })}
    </div>
  );
}

/** นับขึ้นทีละ 1 ทุก step ms จนครบ (reduced motion = ครบทันที) */
function useStagger(total: number, step = FLIP_STEP_MS, delay = 300) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (prefersReducedMotion()) {
      setShown(total);
      return;
    }
    let i = 0;
    let interval = 0;
    const start = window.setTimeout(() => {
      interval = window.setInterval(() => {
        i += 1;
        setShown(i);
        if (i >= total) window.clearInterval(interval);
      }, step);
    }, delay);
    return () => {
      window.clearTimeout(start);
      window.clearInterval(interval);
    };
  }, [total, step, delay]);
  return shown;
}

// ---------- กลางวันและโหวต ----------

function StartVote({ ctx }: { ctx: Ctx }) {
  const { m } = ctx;
  const [asking, setAsking] = useState(false);
  return (
    <div className="space-y-2">
      <p className="text-center text-xs text-muted-foreground">{m.startVote.hint}</p>
      {ctx.canControl &&
        (asking ? (
          <Confirm
            ctx={ctx}
            text={m.startVote.confirm}
            onConfirm={() => {
              setAsking(false);
              void ctx.send({ type: 'START_VOTE' });
            }}
            onCancel={() => setAsking(false)}
          />
        ) : (
          <Button block variant="secondary" disabled={ctx.busy} onClick={() => setAsking(true)}>
            {m.startVote.button}
          </Button>
        ))}
    </div>
  );
}

function VotePanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const vote = view.vote;
  const you = view.you;
  const [target, setTarget] = useState<PlayerId | 'skip' | null>(null);
  if (!vote) return null;
  const alive = new Set(aliveIds(view));
  const targets = vote.candidates.filter((c) => c !== view.me && alive.has(c));
  const revote = vote.round > 1;
  const banished = view.banished === view.me;
  const canVote =
    you.role !== 'spectator' && you.role !== 'moderator' && you.alive && !banished && !vote.iVoted;

  let body: ReactNode;
  if (vote.iVoted) {
    body = (
      <p className="py-2 text-center font-semibold">
        {vote.myVote ? m.vote.voted(ctx.nameOf(vote.myVote)) : m.vote.abstained}
      </p>
    );
  } else if (canVote) {
    body = target ? (
      <Confirm
        ctx={ctx}
        text={target === 'skip' ? m.vote.skipConfirm : m.vote.confirm(ctx.nameOf(target))}
        onConfirm={() => {
          setTarget(null);
          void ctx.send({ type: 'VOTE', target: target === 'skip' ? null : target });
        }}
        onCancel={() => setTarget(null)}
      />
    ) : (
      <>
        <TargetGrid ctx={ctx} ids={targets} onPick={setTarget} />
        <Button block variant="ghost" className="mt-2" onClick={() => setTarget('skip')}>
          {m.vote.skip}
        </Button>
      </>
    );
  } else {
    body = (
      <p className="py-2 text-center text-muted-foreground">
        {you.role === 'moderator' ? m.moderator.noVote : banished ? m.vote.banished : m.vote.dead}
      </p>
    );
  }

  return (
    <Panel label={m.phase.voting} tone="border-destructive" data-testid="vote-panel">
      <CardTitle className="mb-1">{revote ? m.vote.revoteTitle : m.vote.title}</CardTitle>
      <p className="mb-2 text-xs text-muted-foreground">
        {revote ? m.vote.revoteHelp : m.vote.help}
      </p>
      <p className="mb-3 text-sm text-muted-foreground">
        {m.vote.progress(vote.voted.length, vote.eligible)}
      </p>
      {body}
    </Panel>
  );
}

/** ผลโหวตรอบที่ปิดแล้ว: คะแนน + บัตรของทุกคนพลิกทีละใบ */
function VoteResults({ ctx, round, index }: { ctx: Ctx; round: VoteRound; index: number }) {
  const { m } = ctx;
  const entries = Object.entries(round.ballots);
  const shown = useStagger(entries.length);
  return (
    <Panel label={m.vote.result(index)} tone="border-destructive/60" data-testid="vote-results">
      <ul className="mb-3 space-y-1">
        {tally(round).map(({ id, votes }) => (
          <li key={id} className="flex items-center gap-2 rounded-lg px-2 py-1">
            <PixelAvatar name={ctx.nameOf(id)} className="size-6" />
            <span className="min-w-0 flex-1 truncate">{ctx.nameOf(id)}</span>
            <span className="font-mono text-sm">{m.vote.votes(votes)}</span>
          </li>
        ))}
        {/* งด/ไม่โหวต นับเป็นฝ่ายไม่เสนอใคร — คะแนนสูงสุดต้องชนะแถวนี้ */}
        <li
          className="flex items-center gap-2 rounded-lg px-2 py-1 text-muted-foreground"
          data-testid="vote-nobody"
        >
          <span aria-hidden className="grid size-6 place-items-center">
            🤷
          </span>
          <span className="min-w-0 flex-1 truncate">{m.vote.nobody}</span>
          <span className="font-mono text-sm">
            {m.vote.votes(Object.values(round.ballots).filter((t) => t === null).length)}
          </span>
        </li>
      </ul>
      <div className="grid grid-cols-4 gap-2">
        {entries.map(([id, target], i) => (
          <FlipCard
            key={id}
            flipped={i < shown}
            className="aspect-[3/4] w-full"
            back={
              <div className="flex h-full flex-col items-center justify-center gap-1 rounded-xl border border-border bg-muted p-1.5">
                <PixelAvatar name={ctx.nameOf(id)} className="size-8" />
                <span className="w-full truncate text-center text-xs font-semibold">
                  {ctx.nameOf(id)}
                </span>
              </div>
            }
            front={
              <div
                className={cn(
                  'flex h-full flex-col items-center justify-center gap-0.5 rounded-xl border-2 bg-card p-1.5 text-center',
                  target ? 'border-destructive' : 'border-border text-muted-foreground',
                )}
              >
                {target ? (
                  <PixelAvatar name={ctx.nameOf(target)} className="size-7" />
                ) : (
                  <span aria-hidden className="text-2xl font-black leading-none">
                    –
                  </span>
                )}
                <span className="w-full truncate text-[0.65rem] font-semibold leading-tight">
                  {target ? ctx.nameOf(target) : m.vote.none}
                </span>
                <span className="w-full truncate text-[0.6rem] text-muted-foreground">
                  {ctx.nameOf(id)}
                </span>
              </div>
            }
          />
        ))}
      </div>
    </Panel>
  );
}

/** คนบนแท่นแก้ตัว — host/ผู้ดำเนินเกมกดเริ่มโหวตยืนยันก่อนหมดเวลาได้ */
function DefensePanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const [asking, setAsking] = useState(false);
  const trial = view.trial;
  if (!trial) return null;
  const name = ctx.nameOf(trial.target);
  return (
    <Panel label={m.phase.defense} tone="border-destructive" data-testid="defense-panel">
      <OnStand ctx={ctx} target={trial.target} />
      <CardTitle className="mb-1 text-center">{m.defense.title(name)}</CardTitle>
      <p className="mb-3 text-center text-sm text-muted-foreground">
        {trial.target === view.me ? m.defense.you : m.defense.help}
      </p>
      {ctx.canControl &&
        (asking ? (
          <Confirm
            ctx={ctx}
            text={m.defense.skipConfirm}
            onConfirm={() => {
              setAsking(false);
              void ctx.send({ type: 'START_VOTE' });
            }}
            onCancel={() => setAsking(false)}
          />
        ) : (
          <Button block variant="secondary" disabled={ctx.busy} onClick={() => setAsking(true)}>
            {m.defense.skip}
          </Button>
        ))}
    </Panel>
  );
}

/** โหวตยืนยัน: ประหาร / ไม่ประหาร (ยืนยันอีกครั้งก่อนส่ง) */
function TrialPanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const [choice, setChoice] = useState<boolean | null>(null);
  const trial = view.trial;
  const you = view.you;
  if (!trial) return null;
  const name = ctx.nameOf(trial.target);
  const need = Math.floor(trial.eligible / 2) + 1;
  const banished = view.banished === view.me;
  const canVote =
    you.role !== 'spectator' &&
    you.role !== 'moderator' &&
    you.alive &&
    !banished &&
    trial.target !== view.me &&
    !trial.iVoted;
  const mustSpare = you.role === 'pacifist';
  const mustKill = you.role === 'idiot';

  let body: ReactNode;
  if (trial.iVoted) {
    body = <p className="py-2 text-center font-semibold">{m.trial.voted(trial.myVote === true)}</p>;
  } else if (canVote) {
    body =
      choice === null ? (
        <div className="grid grid-cols-2 gap-2">
          <Button
            size="lg"
            variant="destructive"
            disabled={ctx.busy || mustSpare}
            onClick={() => setChoice(true)}
          >
            ⚰️ {m.trial.kill}
          </Button>
          <Button
            size="lg"
            variant="outline"
            disabled={ctx.busy || mustKill}
            onClick={() => setChoice(false)}
          >
            🕊️ {m.trial.spare}
          </Button>
        </div>
      ) : (
        <Confirm
          ctx={ctx}
          text={choice ? m.trial.confirmKill(name) : m.trial.confirmSpare(name)}
          onConfirm={() => {
            const kill = choice;
            setChoice(null);
            void ctx.send({ type: 'TRIAL', kill });
          }}
          onCancel={() => setChoice(null)}
        />
      );
  } else {
    body = (
      <p className="py-2 text-center text-muted-foreground">
        {you.role === 'moderator'
          ? m.moderator.noVote
          : trial.target === view.me
            ? m.trial.onStand
            : banished
              ? m.vote.banished
              : m.vote.dead}
      </p>
    );
  }

  return (
    <Panel label={m.phase.trial} tone="border-destructive" data-testid="trial-panel">
      <OnStand ctx={ctx} target={trial.target} />
      <CardTitle className="mb-1 text-center">{m.trial.title(name)}</CardTitle>
      <p className="mb-1 text-center text-xs text-muted-foreground">{m.trial.help(need)}</p>
      <p className="mb-3 text-center text-sm text-muted-foreground">
        {m.vote.progress(trial.voted.length, trial.eligible)}
      </p>
      {body}
    </Panel>
  );
}

/** คนบนแท่น: อวตารใหญ่บนแท่นไม้ */
function OnStand({ ctx, target }: { ctx: Ctx; target: PlayerId }) {
  return (
    <div className="mb-3 flex flex-col items-center" data-testid="on-stand">
      <div className="animate-rise motion-reduce:animate-none">
        <PixelAvatar
          name={ctx.nameOf(target)}
          className="size-16 rounded-xl ring-2 ring-destructive"
        />
      </div>
      <div aria-hidden className="-mt-1 h-3 w-24 rounded-md bg-[oklch(0.45_0.08_55)] shadow-md" />
      <div aria-hidden className="h-4 w-16 bg-[oklch(0.38_0.07_55)]" />
    </div>
  );
}

/** บัตรโหวตยืนยันที่ปิดแล้ว: ใครโหวตประหาร/ไม่ประหาร */
function TrialBallots({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const last = view.lastTrial;
  if (!last) return null;
  return (
    <div className="mt-3 rounded-xl bg-muted/60 p-2 text-sm" data-testid="trial-ballots">
      <p className="mb-1 text-center font-semibold">{m.trial.result}</p>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-0.5">
        {Object.entries(last.ballots).map(([id, kill]) => (
          <li key={id} className="flex justify-between gap-2">
            <span className="truncate">{ctx.nameOf(id)}</span>
            <span
              className={cn(
                'shrink-0 text-xs font-semibold',
                kill === true ? 'text-destructive' : 'text-muted-foreground',
              )}
            >
              {kill === true
                ? `⚰️ ${m.trial.kill}`
                : kill === false
                  ? `🕊️ ${m.trial.spare}`
                  : m.trial.none}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------- รายชื่อ ไพ่ในเกม และบันทึก ----------

function PlayerList({ ctx, players }: { ctx: Ctx; players: PlayerInfo[] }) {
  const { view, m } = ctx;
  const voted = view.vote?.voted ?? view.trial?.voted ?? [];
  const you = view.you;
  const lovers = you.role !== 'spectator' && you.role !== 'moderator' ? you.lovers : null;
  return (
    <Panel label={m.players}>
      <ul className="divide-y divide-border">
        {view.players.map((p) => {
          const info = players.find((x) => x.id === p.id);
          return (
            <li
              key={p.id}
              className="flex min-h-12 flex-wrap items-center gap-2 py-2"
              data-testid="player-row"
              data-alive={p.alive}
            >
              <PixelAvatar
                name={ctx.nameOf(p.id)}
                className={cn('size-8', !p.alive && 'opacity-40 grayscale')}
              />
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'block truncate font-semibold',
                    p.id === view.me && 'text-primary',
                    !p.alive && 'text-muted-foreground line-through',
                  )}
                >
                  {ctx.nameOf(p.id)}
                  {p.id === view.me && (
                    <span className="ml-1 text-xs text-muted-foreground">({m.you})</span>
                  )}
                  {lovers?.includes(p.id) && <span className="ml-1">💘</span>}
                  {view.trial?.target === p.id && <span className="ml-1">⚖️</span>}
                  {view.silenced === p.id && <span className="ml-1">🤐</span>}
                  {view.banished === p.id && <span className="ml-1">🏚️</span>}
                </span>
                {p.cause && (
                  <span className="block text-xs text-muted-foreground">
                    🪦 {m.causes[p.cause]}
                  </span>
                )}
              </span>
              {/* ผู้ดำเนินเกมดูบทบาทในห้องควบคุม (ซ่อนได้) ไม่โชว์ในรายชื่อ เผื่อจอมีคนอื่นเห็น */}
              {p.role && you.role !== 'moderator' && <RoleBadge ctx={ctx} role={p.role} />}
              {info && !info.online && <Badge variant="outline">{m.offline}</Badge>}
              {voted.includes(p.id) && <Badge variant="secondary">✓</Badge>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function DeckPanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  return (
    <details className="rounded-xl border border-border bg-card p-3" data-testid="deck">
      <summary className="cursor-pointer font-semibold">{m.deck.title}</summary>
      <ul className="mt-3 flex flex-wrap gap-1.5">
        {ROLE_IDS.filter((id) => (view.deck[id] ?? 0) > 0).map((id) => (
          <li key={id} className="rounded-full bg-muted px-2.5 py-1 text-xs">
            {ROLE_EMOJI[id]} {m.roles[id].name} ×{view.deck[id]}
          </li>
        ))}
      </ul>
      <div className="mt-3">
        <Balance points={balanceOf(view.deck)} locale={ctx.locale} />
      </div>
      <ul className="mt-3 space-y-2 text-sm">
        {ROLE_IDS.filter((id) => (view.deck[id] ?? 0) > 0).map((id) => (
          <li key={id}>
            <b>
              {ROLE_EMOJI[id]} {m.roles[id].name}
            </b>{' '}
            <span className="text-muted-foreground">{m.roles[id].help}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Log({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  return (
    <details className="rounded-xl border border-border bg-card p-3" data-testid="log">
      <summary className="cursor-pointer font-semibold">{m.news.log}</summary>
      {view.events.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">{m.news.empty}</p>
      ) : (
        <ol className="mt-2 space-y-1 text-sm">
          {view.events.map((e, i) => (
            <li key={i} className="flex gap-2">
              <span className="w-14 shrink-0 text-muted-foreground">{m.day(e.day)}</span>
              <span>{eventText(ctx, e)}</span>
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

// ---------- ผู้ดำเนินเกม ----------

function ModeratorPanel({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const [open, setOpen] = useState(false);
  const you = view.you;
  if (you.role !== 'moderator') return null;
  return (
    <Panel label={m.moderator.title} tone="border-primary" data-testid="moderator-panel">
      <p className="mb-2 text-xs text-muted-foreground">{m.moderator.help}</p>
      <Button block variant="outline" onClick={() => setOpen((o) => !o)}>
        {open ? m.moderator.hide : m.moderator.show}
      </Button>
      {open ? (
        <div className="mt-3 space-y-2 text-sm">
          <ul className="divide-y divide-border">
            {view.players.map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-1.5" data-testid="moderator-row">
                <span className={cn('min-w-0 flex-1 truncate', !p.alive && 'line-through')}>
                  {ctx.nameOf(p.id)}
                </span>
                {p.role && <RoleBadge ctx={ctx} role={p.role} />}
                {view.phase === 'night' && p.alive && (
                  <span className="w-20 truncate text-right text-xs text-muted-foreground">
                    {p.id in you.acts
                      ? `→ ${you.acts[p.id] ? ctx.nameOf(you.acts[p.id] as string) : '–'}`
                      : m.moderator.waiting}
                  </span>
                )}
              </li>
            ))}
          </ul>
          {you.victim && <p>🐺 {m.moderator.victim(ctx.nameOf(you.victim))}</p>}
          {you.lovers && <p>💘 {you.lovers.map(ctx.nameOf).join(' + ')}</p>}
          <p>🧪 {m.nightPanel.potions(you.potions.heal, you.potions.poison)}</p>
        </div>
      ) : (
        <p className="mt-2 text-center text-xs text-muted-foreground">{m.moderator.hidden}</p>
      )}
    </Panel>
  );
}

// ---------- จบเกม ----------

function Reveal({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const result = view.result;
  const reveal = view.reveal;
  const shown = useStagger(view.players.length, 260, 600);
  const done = shown >= view.players.length;
  if (!result || !reveal) return null;
  const title = result.winner ? m.reveal.winners[result.winner] : m.reveal.noWinner;

  return (
    <div className="flex flex-col gap-4" data-testid="reveal">
      <News ctx={ctx} />
      <Panel label={m.reveal.roles}>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {view.players.map((p, i) => {
            const role = reveal.roles[p.id] ?? 'villager';
            const won = result.winners.includes(p.id);
            return (
              <div key={p.id} data-testid="reveal-card" data-role={role}>
                <FlipCard
                  flipped={i < shown}
                  className="aspect-[5/7] w-full"
                  back={<CardBack emblem={emblem} />}
                  front={
                    <CardFace
                      className={cn(
                        won && 'ring-2 ring-success',
                        ROLES[role].team === 'wolves' && 'bg-destructive/10',
                      )}
                    >
                      <div className="flex flex-col items-center gap-0.5">
                        <span aria-hidden className="text-3xl leading-none">
                          {ROLE_EMOJI[role]}
                        </span>
                        <span
                          className={cn(
                            'w-full truncate text-xs font-bold',
                            !p.alive && 'line-through opacity-60',
                          )}
                        >
                          {ctx.nameOf(p.id)}
                        </span>
                        <span className="w-full truncate text-[0.65rem] text-muted-foreground">
                          {m.roles[role].name}
                        </span>
                        {reveal.lovers?.includes(p.id) && <span aria-hidden>💘</span>}
                        {won && (
                          <span className="text-[0.65rem] font-bold text-success">
                            +{result.points}
                          </span>
                        )}
                      </div>
                    </CardFace>
                  }
                />
              </div>
            );
          })}
        </div>
      </Panel>

      {done ? (
        <>
          <div className="text-center">
            <p
              data-testid="reveal-winner"
              data-winner={result.winner ?? 'none'}
              className={cn(
                'inline-block animate-stamp rounded-xl border-4 px-4 py-1 text-3xl font-black motion-reduce:animate-none',
                result.winner === 'village'
                  ? 'border-success text-success'
                  : result.winner === 'wolves'
                    ? 'border-destructive text-destructive'
                    : 'border-border text-foreground',
              )}
            >
              {title}
            </p>
            <p className="mt-2 text-muted-foreground">{m.reveal.reasons[result.reason]}</p>
            {result.winners.length > 0 && (
              <p data-testid="reveal-winners" className="mt-1 font-semibold">
                {m.reveal.gained(result.winners.map(ctx.nameOf).join(', '), result.points)}
              </p>
            )}
          </div>
          <div className="animate-rise motion-reduce:animate-none">
            <Scoreboard ctx={ctx} />
          </div>
          <div className="animate-rise [animation-delay:150ms] motion-reduce:animate-none">
            {ctx.canControl ? (
              <Button
                block
                size="lg"
                disabled={ctx.busy}
                onClick={() => void ctx.send({ type: 'NEXT_ROUND' })}
              >
                {view.matchOver ? m.reveal.newMatch : m.reveal.nextRound}
              </Button>
            ) : (
              <p className="text-center text-muted-foreground">{m.reveal.waitingHost}</p>
            )}
          </div>
          <Log ctx={ctx} />
        </>
      ) : (
        <p className="animate-pulse text-center text-sm text-muted-foreground motion-reduce:animate-none">
          {m.reveal.suspense}
        </p>
      )}
    </div>
  );
}

function Scoreboard({ ctx }: { ctx: Ctx }) {
  const { view, m } = ctx;
  const winners = view.result?.winners ?? [];
  const champs = view.matchOver ? champions(view) : [];
  return (
    <Panel
      label={view.matchOver ? m.reveal.matchOver : m.reveal.scoreboard}
      tone={view.matchOver ? 'border-success' : undefined}
      data-testid="scoreboard"
    >
      {champs.length > 0 && (
        <p
          data-testid="champions"
          className="mb-3 text-center text-xl font-black text-success animate-stamp motion-reduce:animate-none"
        >
          🏆 {m.reveal.champions(champs.map(ctx.nameOf).join(', '))}
        </p>
      )}
      <ol className="space-y-1">
        {standings(view).map(({ id, score, rank }) => (
          <li
            key={id}
            className={cn(
              'flex min-h-10 items-center gap-2 rounded-lg px-2',
              champs.includes(id) && 'bg-success/10 font-bold',
            )}
          >
            <span className="w-5 text-center font-mono text-sm text-muted-foreground">{rank}</span>
            <PixelAvatar name={ctx.nameOf(id)} className="size-7" />
            <span className={cn('min-w-0 flex-1 truncate', id === view.me && 'text-primary')}>
              {ctx.nameOf(id)}
            </span>
            {winners.includes(id) && (
              <span className="text-xs text-success">+{view.result?.points ?? 1}</span>
            )}
            <span className="font-mono text-sm font-semibold">{m.reveal.points(score)}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
