import { test, expect } from '@playwright/test';

test('pit replay explains a call, hides outcomes until reveal, and supports playback and mobile', async ({ page }) => {
  const apiCalls = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/')) apiCalls.push(request.url());
  });
  await page.goto('/f1.html');
  await expect(page.locator('#lap')).toHaveText('36 / 66');
  await expect(page.locator('#call')).toHaveText('STAY OUT');
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next lap' }).click();
  await expect(page.locator('#lap')).toHaveText('39 / 66');
  await expect(page.locator('#call')).toHaveText('BOX THIS LAP');
  await expect(page.locator('#margin')).toHaveText('Ensemble score 76.2% / call threshold 60.0%');
  await expect(page.locator('#why')).toContainText('25.0% of the score to Jev');
  await expect(page.locator('#actual')).not.toContainText('PITTED');
  await page.getByRole('button', { name: 'Reveal team decision' }).click();
  await expect(page.locator('#actual')).toHaveText('The team PITTED on this lap.');
  await page.getByRole('button', { name: 'Next lap' }).click();
  await expect(page.locator('#call')).toHaveText('STAY OUT');
  await expect(page.getByRole('button', { name: 'Reveal team decision' })).toBeEnabled();
  await page.getByRole('button', { name: 'Restart race' }).click();
  await expect(page.locator('#lap')).toHaveText('2 / 66');
  await page.getByRole('button', { name: 'Play replay' }).click();
  await expect(page.locator('#lap')).toHaveText('3 / 66');
  await page.getByRole('button', { name: 'Pause replay' }).click();
  await page.getByRole('button', { name: 'Jump to pit window' }).click();
  await expect(page.locator('#lap')).toHaveText('36 / 66');
  await page.locator('#scrub').fill('58');
  await expect(page.getByRole('button', { name: 'Next lap' })).toBeDisabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Jump to pit window' }).click();
  await expect(page.locator('#call')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(apiCalls).toEqual([]);
});
