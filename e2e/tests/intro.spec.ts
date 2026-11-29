import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { closeAll, createRoom, t } from './helpers';
import type { Player } from './helpers';

let players: Player[] = [];

test.afterEach(async () => {
  await closeAll(players);
  players = [];
});

/** ห้องที่มี host กับบอท 2 ตัว พร้อมเริ่มเกม */
async function lobbyWithBots(page: Page, url: string) {
  await page.goto(`${url}?bots=1`);
  for (const n of [1, 2]) {
    await page.getByRole('button', { name: `🤖 ${t.room.addBot}`, exact: true }).click();
    await expect(page.getByText(t.room.botName(n), { exact: true })).toBeVisible();
  }
}

test('ฉากของเกม: เล่นจนจบแล้วเข้าเกมเอง รีเฟรชแล้วไม่เล่นซ้ำ', async ({ browser }) => {
  const { host, code } = await createRoom(browser, 'แอน', 'spyfall', { watchIntro: true });
  players = [host];
  const { page } = host;
  await lobbyWithBots(page, `/r/${code}`);
  // ฉากโหลดล่วงหน้าตอนอยู่ล็อบบี้ ให้เวลา dev server compile ไฟล์ฉากครั้งแรก
  await page.waitForTimeout(3_000);

  const intro = page.getByTestId('game-intro');
  await page.getByRole('button', { name: t.room.start, exact: true }).click();
  await expect(intro).toHaveAttribute('data-scene', 'spyfall');
  await expect(page.locator('main')).toHaveAttribute('inert', '');

  await expect(intro).toHaveCount(0);
  await expect(page.locator('[data-phase="questioning"]')).toBeVisible();
  await expect(page.locator('main')).not.toHaveAttribute('inert', '');

  await page.reload();
  await expect(page.locator('[data-phase="questioning"]')).toBeVisible();
  await expect(intro).toHaveCount(0);
});

test('เกมที่ยังไม่มีฉาก: เห็นหน้าโหลดกลาง แตะแล้วข้ามเข้าเกมได้', async ({ browser }) => {
  const { host, code } = await createRoom(browser, 'แอน', 'boss', { watchIntro: true });
  players = [host];
  const { page } = host;
  await lobbyWithBots(page, `/r/${code}`);

  const intro = page.getByTestId('game-intro');
  await page.getByRole('button', { name: t.room.start, exact: true }).click();
  await expect(intro).toHaveAttribute('data-scene', 'loading');
  await expect(intro.getByText(t.intro.preparing)).toBeVisible();
  await intro.getByText(t.intro.skip).click();
  await expect(intro).toHaveCount(0);
  await expect(page.getByTestId('player-chip').first()).toBeVisible();
});
