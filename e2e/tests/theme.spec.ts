import { expect, test } from '@playwright/test';

test.use({ colorScheme: 'dark' });

test('โทนสี: เริ่มตามเครื่อง → สลับแล้วจำข้ามหน้าและรีเฟรช → สลับกลับแล้วตามเครื่องอีกครั้ง', async ({
  page,
}) => {
  const html = page.locator('html');
  const toggle = page.getByTestId('theme-toggle');

  await page.goto('/');
  await expect(html).toHaveAttribute('data-theme', 'dark');

  // ปุ่มกดได้หลัง hydrate เท่านั้น จึงกดซ้ำจนเปลี่ยน
  await expect(async () => {
    if ((await html.getAttribute('data-theme')) === 'dark') await toggle.click();
    await expect(html).toHaveAttribute('data-theme', 'light', { timeout: 500 });
  }).toPass();
  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.goto('/play/spyfall');
  await expect(html).toHaveAttribute('data-theme', 'light');

  await expect(async () => {
    if ((await html.getAttribute('data-theme')) === 'light') await toggle.click();
    await expect(html).toHaveAttribute('data-theme', 'dark', { timeout: 500 });
  }).toPass();
  // ตรงกับเครื่องแล้ว จึงเปลี่ยนตามเครื่องทันทีโดยไม่ต้องรีเฟรช
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(html).toHaveAttribute('data-theme', 'light');
});
