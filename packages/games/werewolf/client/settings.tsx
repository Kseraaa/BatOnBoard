'use client';

import { cn } from '@batonboard/ui';
import type { GameSettingsProps, Locale } from '@batonboard/ui';
import { useEffect, useState } from 'react';
import { DEFAULT_DAY_MS, DEFAULT_NIGHT_MS, MIN_PLAYERS } from '../rules/constants';
import {
  balanceOf,
  dealtDeck,
  deckSize,
  maxWolvesFor,
  presetDeck,
  ROLE_IDS,
  ROLES,
} from '../rules/roles';
import type { RoleCounts, RoleId, Team } from '../rules/roles';
import type { WerewolfOptions } from '../rules/types';
import { balanceTone } from './logic';
import { ROLE_EMOJI, werewolfMessages } from './messages';

const DAY_CHOICES = [60, 120, 180, 300, 600];
const NIGHT_CHOICES = [30, 45, 60, 90, 120];
const ROUND_CHOICES = [null, 3, 5, 7, 10];

function readOptions(raw: unknown): WerewolfOptions {
  const o = (raw ?? {}) as Partial<WerewolfOptions>;
  return {
    dayMs: o.dayMs ?? DEFAULT_DAY_MS,
    nightMs: o.nightMs ?? DEFAULT_NIGHT_MS,
    ...(o.deck !== undefined && { deck: o.deck }),
    ...(o.rounds !== undefined && { rounds: o.rounds }),
    ...(o.moderator !== undefined && { moderator: o.moderator }),
  };
}

export function WerewolfSettings({
  options,
  playerCount,
  players: roomPlayers,
  locale,
  editable,
  onChange,
}: GameSettingsProps) {
  const m = werewolfMessages[locale].settings;
  // สำเนาในเครื่อง: กด + หลายครั้งติดกันก่อน server ตอบ จะได้ไม่ส่งค่าเก่าทับ
  const incoming = JSON.stringify(readOptions(options));
  const [current, setCurrent] = useState<WerewolfOptions>(() => readOptions(options));
  useEffect(() => setCurrent(JSON.parse(incoming) as WerewolfOptions), [incoming]);
  const players = Math.max(MIN_PLAYERS, playerCount ?? MIN_PLAYERS);

  function update(patch: Partial<WerewolfOptions>) {
    // ค่า undefined = ลบ key ออก (JSON ไม่มี undefined และ zod ตรวจ optional ตาม key)
    const next = Object.fromEntries(
      Object.entries({ ...current, ...patch }).filter(([, v]) => v !== undefined),
    ) as unknown as WerewolfOptions;
    setCurrent(next);
    onChange(next);
  }

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">{m.story}</p>
      <ModeratorPicker
        moderator={current.moderator}
        players={roomPlayers ?? []}
        locale={locale}
        editable={editable}
        onChange={(moderator) => update({ moderator })}
      />
      <DeckEditor
        deck={current.deck}
        players={players}
        locale={locale}
        editable={editable}
        onChange={(deck) => update({ deck })}
      />
      <Choices
        label={m.day}
        editable={editable}
        choices={DAY_CHOICES.map((s) => ({
          key: String(s),
          label: m.minutes(s / 60),
          selected: s * 1000 === current.dayMs,
          pick: () => update({ dayMs: s * 1000 }),
        }))}
      />
      <Choices
        label={m.night}
        editable={editable}
        choices={NIGHT_CHOICES.map((s) => ({
          key: String(s),
          label: s < 60 ? m.seconds(s) : m.minutes(s / 60),
          selected: s * 1000 === current.nightMs,
          pick: () => update({ nightMs: s * 1000 }),
        }))}
      />
      <Choices
        label={m.rounds}
        hint={m.roundsHint}
        editable={editable}
        choices={ROUND_CHOICES.map((n) => ({
          key: String(n),
          label: n === null ? m.unlimited : m.roundCount(n),
          selected: n === (current.rounds ?? null),
          pick: () => update({ rounds: n ?? undefined }),
        }))}
      />
    </div>
  );
}

/** มี/ไม่มีผู้ดำเนินเกม และเลือกว่าใคร (บอทเป็นไม่ได้ เพราะไม่มีใครมองจอแทน) */
function ModeratorPicker({
  moderator,
  players,
  locale,
  editable,
  onChange,
}: {
  moderator: string | undefined;
  players: NonNullable<GameSettingsProps['players']>;
  locale: Locale;
  editable: boolean;
  onChange(moderator: string | undefined): void;
}) {
  const m = werewolfMessages[locale].settings;
  const on = moderator !== undefined;
  const host = players.find((p) => p.host);
  const humans = players.filter((p) => !p.bot);
  const gone = on && !players.some((p) => p.id === moderator);
  return (
    <div className="space-y-2">
      <Choices
        label={m.moderator}
        hint={on ? m.moderatorHint : m.moderatorNoneHint}
        editable={editable}
        columns={2}
        testId="moderator-mode"
        choices={[false, true].map((c) => ({
          key: String(c),
          label: c ? m.moderatorSome : m.moderatorNone,
          selected: c === on,
          pick: () => onChange(c ? (moderator ?? host?.id ?? humans[0]?.id) : undefined),
        }))}
      />
      {on && (
        <div className="space-y-1.5">
          <p className="text-xs font-semibold">{m.moderatorWho}</p>
          <div
            className="flex flex-wrap gap-1.5"
            role="radiogroup"
            aria-label={m.moderatorWho}
            data-testid="moderator-pick"
          >
            {humans.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === moderator}
                disabled={!editable}
                onClick={() => onChange(p.id)}
                className={cn(
                  'flex h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-semibold transition-colors disabled:cursor-default',
                  p.id === moderator
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-muted text-muted-foreground',
                )}
              >
                🎙️ {p.name}
              </button>
            ))}
          </div>
          {gone && <p className="text-xs text-destructive">{m.moderatorGone}</p>}
        </div>
      )}
    </div>
  );
}

/** เลือกชุดแนะนำ หรือจัดกองเองด้วย +/− พร้อมแต้มสมดุล */
function DeckEditor({
  deck,
  players,
  locale,
  editable,
  onChange,
}: {
  deck: RoleCounts | undefined;
  players: number;
  locale: Locale;
  editable: boolean;
  onChange(deck: RoleCounts | undefined): void;
}) {
  const msg = werewolfMessages[locale];
  const m = msg.settings;
  const custom = deck !== undefined;
  const shown = deck ?? presetDeck(players);
  const size = deckSize(shown);
  const wolves = shown.werewolf ?? 0;
  const maxWolves = maxWolvesFor(players);
  const [tab, setTab] = useState<Team>('village');
  const TEAMS: Team[] = ['village', 'wolves', 'tanner'];
  const inTeam = (team: Team) => ROLE_IDS.filter((id) => ROLES[id].team === team);

  function bump(id: RoleId, delta: number) {
    const n = Math.max(0, Math.min(ROLES[id].max, (shown[id] ?? 0) + delta));
    onChange(
      Object.fromEntries(
        ROLE_IDS.map((r) => [r, r === id ? n : (shown[r] ?? 0)] as const).filter(([, c]) => c > 0),
      ),
    );
  }

  return (
    <div className="space-y-2" data-testid="deck-editor">
      <Choices
        label={m.deck}
        editable={editable}
        columns={2}
        testId="deck-mode"
        choices={[false, true].map((c) => ({
          key: String(c),
          label: c ? m.custom : m.auto,
          selected: c === custom,
          pick: () => onChange(c ? presetDeck(players) : undefined),
        }))}
      />
      <p className="text-xs text-muted-foreground">{custom ? m.customHint : m.autoHint(players)}</p>
      <Balance points={balanceOf(dealtPreview(shown, players))} locale={locale} />
      <p className="text-xs font-semibold" data-testid="deck-size">
        {m.cards(size, players)}
      </p>
      {size < players && <p className="text-xs text-muted-foreground">{m.fill(players - size)}</p>}
      {size > players && <p className="text-xs text-muted-foreground">{m.trim(size - players)}</p>}
      {wolves > maxWolves && (
        <p className="text-xs text-muted-foreground">{m.tooManyWolves(maxWolves)}</p>
      )}
      <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {TEAMS.map((team) => {
          const count = inTeam(team).reduce((sum, id) => sum + (shown[id] ?? 0), 0);
          return (
            <button
              key={team}
              type="button"
              role="tab"
              aria-selected={tab === team}
              data-testid="deck-tab"
              data-team={team}
              onClick={() => setTab(team)}
              className={cn(
                'min-h-11 rounded-lg px-2 text-sm font-semibold transition-colors',
                tab === team
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {m.tabs[team]}
              <span className="ml-1 font-mono text-xs opacity-70">{count}</span>
            </button>
          );
        })}
      </div>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {inTeam(tab).filter((id) => custom || (shown[id] ?? 0) > 0).length === 0 && (
          <li className="px-3 py-4 text-center text-xs text-muted-foreground">—</li>
        )}
        {inTeam(tab)
          .filter((id) => custom || (shown[id] ?? 0) > 0)
          .map((id) => {
            const n = shown[id] ?? 0;
            const role = msg.roles[id];
            const points = ROLES[id].points;
            const canEdit = editable && custom;
            return (
              <li
                key={id}
                data-role={id}
                className={cn(
                  'flex min-h-14 items-center gap-2 px-2 py-1.5',
                  n === 0 && 'opacity-60',
                )}
              >
                <span aria-hidden className="w-7 text-center text-xl">
                  {ROLE_EMOJI[id]}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{role.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">{role.short}</span>
                </span>
                <span
                  className={cn(
                    'w-10 text-right font-mono text-xs font-semibold',
                    points > 0 ? 'text-success' : 'text-destructive',
                  )}
                  title={m.points}
                >
                  {points > 0 ? `+${points}` : points}
                </span>
                {canEdit ? (
                  <span className="flex items-center gap-1">
                    <Step
                      label={`− ${role.name}`}
                      disabled={n === 0 || (id === 'werewolf' && n === 1)}
                      onClick={() => bump(id, -1)}
                    >
                      −
                    </Step>
                    <span className="w-6 text-center font-mono font-bold" data-testid="role-count">
                      {n}
                    </span>
                    <Step
                      label={`+ ${role.name}`}
                      disabled={n >= ROLES[id].max}
                      onClick={() => bump(id, 1)}
                    >
                      +
                    </Step>
                  </span>
                ) : (
                  <span className="w-8 text-center font-mono font-bold">×{n}</span>
                )}
              </li>
            );
          })}
      </ul>
    </div>
  );
}

/** กองที่จะแจกจริงสำหรับจำนวนคนนี้ (เติม/ตัด) — ใช้คิดแต้มให้ตรงกับที่จะได้เล่น */
function dealtPreview(deck: RoleCounts, players: number): RoleCounts {
  const counts: RoleCounts = {};
  for (const r of dealtDeck(deck, players)) counts[r] = (counts[r] ?? 0) + 1;
  return counts;
}

/** แถบแต้มสมดุล: ซ้าย = หมาป่าได้เปรียบ ขวา = ชาวบ้านได้เปรียบ */
export function Balance({ points, locale }: { points: number; locale: Locale }) {
  const m = werewolfMessages[locale];
  const tone = balanceTone(points);
  const pos = Math.max(0, Math.min(100, 50 + points * 5));
  return (
    <div className="space-y-1" data-testid="balance">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-semibold">{m.deck.balance}</span>
        <span
          className={cn(
            'font-mono font-bold',
            tone === 'village' && 'text-success',
            tone === 'wolves' && 'text-destructive',
          )}
        >
          {points > 0 ? `+${points}` : points} · {m.balance[tone]}
        </span>
      </div>
      <div className="relative h-2.5 rounded-full bg-[linear-gradient(to_right,var(--destructive),var(--muted)_40%,var(--muted)_60%,var(--success))]">
        <span
          aria-hidden
          className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background bg-foreground shadow transition-[left] duration-300 motion-reduce:transition-none"
          style={{ left: `${pos}%` }}
        />
      </div>
    </div>
  );
}

function Step({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick(): void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-10 place-items-center rounded-lg bg-muted text-lg font-bold transition-colors hover:bg-primary/15 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function Choices({
  label,
  hint,
  editable,
  testId,
  columns = 5,
  choices,
}: {
  label: string;
  hint?: string;
  editable: boolean;
  testId?: string;
  columns?: 2 | 5;
  choices: { key: string; label: string; selected: boolean; pick(): void }[];
}) {
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">{label}</p>
      <div
        className={cn('grid gap-1.5', columns === 2 ? 'grid-cols-2' : 'grid-cols-5')}
        role="radiogroup"
        aria-label={label}
        data-testid={testId}
      >
        {choices.map((c) => (
          <button
            key={c.key}
            type="button"
            role="radio"
            aria-checked={c.selected}
            disabled={!editable}
            onClick={c.pick}
            className={cn(
              'h-11 rounded-lg px-1 text-sm font-semibold transition-colors disabled:cursor-default',
              c.selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
              !editable && !c.selected && 'opacity-50',
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
