import { expect, test } from '@playwright/test';

test('loads the application shell with all major regions in order', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByTestId('tab-bar')).toBeVisible();
  await expect(page.getByTestId('menu-bar')).toBeVisible();
  await expect(page.getByTestId('formatting-toolbar')).toBeVisible();
  await expect(page.getByTestId('editor-workspace')).toBeVisible();
  await expect(page.getByTestId('status-bar')).toBeVisible();
  await expect(page.getByRole('tablist', { name: 'Open notes' })).toBeVisible();
  await expect(page.locator('aside')).toHaveCount(0);

  const tops = await page.evaluate(() => {
    const ids = ['tab-bar', 'menu-bar', 'formatting-toolbar', 'editor-workspace', 'status-bar'];
    return ids.map((id) => {
      const element = document.querySelector(`[data-testid="${id}"]`);
      return element ? element.getBoundingClientRect().top : -1;
    });
  });
  expect(tops).toEqual([...tops].sort((left, right) => left - right));
  expect(tops.every((top) => top >= 0)).toBe(true);
});

test('opens a menu, shows disabled planned actions, and closes with Escape', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('menuitem', { name: 'File' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /^New tab/ })).toBeEnabled();
  await expect(page.getByRole('menuitem', { name: /Save/ }).first()).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('changes theme and accent, and restores them after reload', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Appearance' }).click();
  await expect(page.getByRole('dialog', { name: 'Appearance settings' })).toBeVisible();

  await page.getByRole('radio', { name: 'Dark' }).check();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await page.getByRole('radio', { name: 'Violet accent' }).check();
  const accent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
  );
  expect(accent).toBe('#b79cff');

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const restoredAccent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
  );
  expect(restoredAccent).toBe('#b79cff');
});

test('remains usable in a narrow window', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/');

  await expect(page.getByTestId('editor-workspace')).toBeVisible();
  await expect(page.getByTestId('status-bar')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Meeting notes, unsaved changes' })).toBeVisible();

  const layout = await page.evaluate(() => ({
    pageWidth: document.documentElement.scrollWidth,
    viewportWidth: window.innerWidth,
    toolbarScrolls:
      (document.querySelector('[data-testid="formatting-toolbar"]') as HTMLElement).scrollWidth >
      (document.querySelector('[data-testid="formatting-toolbar"]') as HTMLElement).clientWidth,
  }));

  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.toolbarScrolls).toBe(true);
});

test('handles tab overflow without widening the window', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/');

  for (let index = 0; index < 8; index += 1) {
    await page.getByRole('button', { name: 'New tab' }).click();
  }

  const layout = await page.evaluate(() => {
    const strip = document.querySelector('.tab-strip') as HTMLElement;
    return {
      stripScrolls: strip.scrollWidth > strip.clientWidth,
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    };
  });

  expect(layout.stripScrolls).toBe(true);
  expect(layout.pageWidth).toBeLessThanOrEqual(layout.viewportWidth);
});

test('keeps the Phase 0 validation harness at the prototype route', async ({ page }) => {
  await page.goto('/#/prototype');

  await expect(page.getByRole('heading', { name: 'LiNote document prototype' })).toBeVisible();
  await expect(page.getByTestId('backend-panel')).toContainText('Browser');
  await expect(page.getByTestId('database-panel')).toContainText('desktop application only');
  await expect(page.getByTestId('rich-preview')).toContainText('LiNote document model');
});

test('still reconciles plain-mode edits in the prototype', async ({ page }) => {
  await page.goto('/#/prototype');

  await page.getByRole('button', { name: 'Switch to plain mode' }).click();
  const editor = page.getByTestId('plain-editor');
  await expect(editor).toHaveValue(/LiNote document model/);

  await editor.fill('A shorter note with **no markdown** required.');
  await page.getByRole('button', { name: 'Switch to rich mode' }).click();

  await expect(page.getByTestId('rich-preview')).toContainText(
    'A shorter note with **no markdown** required.',
  );
  await expect(page.getByTestId('mode-status')).toContainText('reconciled');

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByTestId('rich-preview')).toContainText('LiNote document model');
});
