import { expect } from '@playwright/test';

// Exercise the plugin's rendered home, including transitions between the
// company views and the existing folder readers. This is the native journey.
export async function verifyDesign(page) {
  const nav = (name) =>
    page.locator('#live-workspace nav').getByText(name, { exact: true }).click();
  const header = page.locator('.gb header').first();
  const view = page.locator('.app .view.on');
  const search = page.getByLabel('Search activity');
  await nav('Overview');
  await expect(view).toHaveAttribute('data-view', 'home');
  await expect(page.locator('.app-header')).toBeHidden();
  await expect(page.locator('#gq')).toBeHidden();
  await expect(search).toBeVisible();
  await expect(header).toContainText('CRM incomplete');
  await expect(view).not.toContainText('every connection works');
  await expect(view).toContainText('No open Brain questions or decisions.');
  const setup = view.locator('.brain-setup');
  await setup.locator('summary').click();
  await expect(setup.locator('.rowline').first()).toBeVisible();
  await setup.locator('summary').click();
  for (const name of ['Skills', 'Configuration', 'Workflows', 'Overview']) {
    await nav(name);
    await expect(header.locator('strong')).toHaveText(name);
    await expect(view.locator(':scope > .head h1')).toHaveText(name);
  }
  const tools = page.locator('.gb-tools');
  await tools.locator('summary').click();
  await expect(page.locator('#agent-picker')).toBeVisible();
  await expect(page.locator('#brain-health')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(tools.locator('.gb-popover')).toBeHidden();
  await tools.locator('summary').click();
  await tools.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(view).toHaveAttribute('data-view', 'admin');
  await page.keyboard.press('Meta+k');
  await expect(search).toBeFocused();
  // Native spelling suggestions also work in the shared palette.
  await search.fill('Noxthxxnd');
  await expect(page.locator('.gb-results')).toContainText('Closest names');
  await page.locator('.gb-results button').filter({ hasText: 'Northwind Studio' }).click();
  await expect(search).toHaveValue('Northwind Studio');
  await page.keyboard.press('Escape');
  await page.keyboard.press('/');
  await expect(search).toBeFocused();
  await search.fill('Nolan');
  await expect(page.locator('.gb-results')).toContainText('Call Nolan');
  await page.locator('[data-brain-result="entity"]').filter({ hasText: 'Nolan Moss' }).click();
  await expect(view).toHaveAttribute('data-view', 'entities');
  await expect(view).toContainText('Nolan Moss');
  await nav('Operating Day');
  await page.keyboard.press('Control+k');
  await search.fill('onboarding');
  await page.locator('[data-brain-result="note"]').filter({ hasText: 'pending' }).first().click();
  await expect(view).toBeVisible();
  await expect(view).toContainText('Onboarding');
  await nav('Configuration');
  const original = page.viewportSize();
  try {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 780 });
      await expect(header.getByRole('button', { name: 'Menu', exact: true })).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBe(width);
    }
  } finally {
    await page.setViewportSize(original);
  }
}
