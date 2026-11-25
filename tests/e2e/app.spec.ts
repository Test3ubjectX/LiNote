import { expect, test } from '@playwright/test';

test('loads the Phase 0 shell in a browser preview', async ({ page }) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'LiNote', level: 1 })).toBeVisible();
  await expect(page.getByTestId('backend-panel')).toContainText('Browser');
  await expect(page.getByTestId('database-panel')).toContainText('desktop application only');
  await expect(page.getByTestId('rich-preview')).toContainText('LiNote document model');
});

test('reconciles plain-mode edits back into the canonical document', async ({ page }) => {
  await page.goto('/');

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
