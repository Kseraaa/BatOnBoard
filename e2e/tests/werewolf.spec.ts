import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { werewolfMessages } from '../../packages/games/werewolf/client/messages';
import type { RoleId } from '../../packages/games/werewolf/rules/roles';
import { closeAll, createRoom, joinRoom, t } from './helpers';
import type { Player } from './helpers';

const m = werewolfMessages.th;
const NAMES = ['แอน', 'บีม', 'ซีซี', 'ดิว', 'อีฟ'];
let players: Player[] = [];

test.afterEach(async () => {
  await closeAll(players);
  players = [];
});

/** 5 คน = ชุดแนะนำ: หมาป่า 1, ผู้หยั่งรู้ 1, ผู้ต้องสาป 1, ชาวบ้าน 2 */
async function startWerewolf(browser: Browser) {
  const [hostName, ...others] = NAMES as [string, ...string[]];
  const { host, code } = await createRoom(browser, hostName, 'werewolf');
  const list = [host];
  for (const name of others) list.push(await joinRoom(browser, code, name));
  await expect(host.page.getByText(t.room.players(NAMES.length, 16))).toBeVisible();
  await host.page.getByRole('button', { name: t.room.start, exact: true }).click();
  for (const p of list) await expect(p.page.locator('[data-phase="night"]')).toBeVisible();
  return list;
}

async function readRole(page: Page): Promise<RoleId> {
  const show = page.getByRole('button', { name: m.card.show, exact: true });
  if (await show.isVisible()) await show.click();
  const card = page.getByTestId('role-card');
  await expect(card).toBeVisible();
  return (await card.getAttribute('data-role')) as RoleId;
}

/** กดตอนกลางคืน: target = ชื่อ หรือ null = ข้าม */
async function nightAct(page: Page, target: string | null) {
  const panel = page.getByTestId('night-panel');
  await (
    target
      ? panel.getByRole('button').filter({ hasText: target })
      : panel.getByRole('button', { name: m.nightPanel.skip, exact: true })
  ).click();
  await page.getByRole('button', { name: m.confirm, exact: true }).click();
}

async function vote(page: Page, target: string) {
  await page.getByTestId('vote-panel').getByRole('button').filter({ hasText: target }).click();
  await expect(page.getByText(m.vote.confirm(target))).toBeVisible();
  await page.getByRole('button', { name: m.confirm, exact: true }).click();
  await expect(
    page.getByText(m.vote.voted(target)).or(page.getByTestId('reveal')).first(),
  ).toBeVisible();
}

test('กลางคืนหมาป่ากัด ผู้หยั่งรู้ส่อง → เช้ามีคนตาย → รีเฟรชเห็นบทบาทเดิม → โหวตประหารหมาป่า → ชาวบ้านชนะ', async ({
  browser,
}) => {
  // 5 browser context + รีเฟรช — ยาวกว่าเทสต์อื่น
  test.slow();
  players = await startWerewolf(browser);
  const cast: { player: Player; role: RoleId }[] = [];
  for (const p of players) cast.push({ player: p, role: await readRole(p.page) });
  expect(cast.map((c) => c.role).sort()).toEqual(
    ['lycan', 'seer', 'villager', 'villager', 'werewolf'].sort(),
  );
  const wolf = cast.find((c) => c.role === 'werewolf') as (typeof cast)[number];
  const seer = cast.find((c) => c.role === 'seer') as (typeof cast)[number];
  const victim = cast.find((c) => c.role === 'villager') as (typeof cast)[number];

  // หมาป่ารู้ว่าตัวเองต้องกัด คนอื่นกดคนที่สงสัย (ไม่มีผล) — หน้าตาเหมือนกันทุกคน
  await expect(wolf.player.page.getByText(m.nightPanel.titles.kill)).toBeVisible();
  await expect(victim.player.page.getByText(m.nightPanel.titles.dream)).toBeVisible();

  // ผู้หยั่งรู้ส่องหมาป่า เห็นผลทันที
  await nightAct(seer.player.page, wolf.player.name);
  await expect(seer.player.page.getByTestId('seer-result')).toHaveText(
    `🔮 ${m.nightPanel.seerResult(wolf.player.name, true)}`,
  );
  await nightAct(wolf.player.page, victim.player.name);
  for (const c of cast) {
    if (c !== wolf && c !== seer) await nightAct(c.player.page, null);
  }

  for (const p of players) {
    await expect(p.page.locator('[data-phase="day"]')).toBeVisible();
    await expect(p.page.getByTestId('news')).toContainText(victim.player.name);
    // ไม่เปิดบทบาทคนตายจนจบเกม
    await expect(p.page.getByTestId('news')).not.toContainText(m.roles.villager.name);
  }
  // คนตายเห็นคำเตือนห้ามบอกใบ้
  await expect(victim.player.page.getByTestId('ghost')).toBeVisible();

  // รีเฟรชกลางเกมแล้วยังเป็นบทบาทเดิม
  await seer.player.page.reload();
  await expect(seer.player.page.locator('[data-phase="day"]')).toBeVisible();
  expect(await readRole(seer.player.page)).toBe('seer');

  const host = players[0] as Player;
  await host.page.getByRole('button', { name: m.startVote.button, exact: true }).click();
  await host.page.getByRole('button', { name: m.confirm, exact: true }).click();
  await expect(victim.player.page.getByText(m.vote.dead)).toBeVisible();

  const alive = cast.filter((c) => c !== victim);
  for (const c of alive) {
    const target = c === wolf ? seer.player.name : wolf.player.name;
    await vote(c.player.page, target);
  }

  for (const p of players) {
    await expect(p.page.getByTestId('reveal-winner')).toHaveText(m.reveal.winners.village);
    await expect(p.page.getByTestId('reveal-card')).toHaveCount(NAMES.length);
  }
  await expect(wolf.player.page.getByTestId('scoreboard')).toContainText(m.reveal.points(1));
});
