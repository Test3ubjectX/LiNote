import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

async function createTab(page: Page) {
  const bar = page.getByTestId('tab-bar');
  await bar.getByRole('button', { name: 'New tab' }).click();
  await expect(page.getByRole('tab', { name: 'Untitled note' }).last()).toBeVisible();
}

/** Plain text is the default, so rich-mode tests opt in explicitly. */
async function createRichTab(page: Page) {
  await createTab(page);
  await page.getByRole('button', { name: 'Rich' }).click();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toBeVisible();
}

async function waitForSaved(page: Page) {
  const status = page.getByTestId('status-bar');
  await expect(status).toContainText('Unsaved changes');
  await expect(status).toContainText('Saved');
}

test('loads the application shell with all major regions in order', async ({ page }) => {
  await page.goto('/');
  await createTab(page);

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

test('opens new tabs in plain-text mode by default', async ({ page }) => {
  await page.goto('/');
  await createTab(page);

  await expect(page.getByRole('textbox', { name: 'Plain-text editor' })).toBeVisible();
  await expect(page.getByTestId('status-bar')).toContainText('Plain text');
  await expect(page.getByRole('button', { name: 'Plain' })).toHaveAttribute('aria-pressed', 'true');
});

test('opens a menu, shows file actions, and closes with Escape', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('menuitem', { name: 'File' }).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /^New tab/ })).toBeEnabled();
  await expect(page.getByRole('menuitem', { name: /^Open/ })).toBeEnabled();
  await expect(page.getByRole('menuitem', { name: /^Import/ })).toBeEnabled();
  // Save needs an open note, so it starts disabled on the empty workspace.
  await expect(page.getByRole('menuitem', { name: /Save/ }).first()).toBeDisabled();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
});

test('opens the Help menu under its trigger, inside the window', async ({ page }) => {
  await page.goto('/');

  const trigger = page.getByRole('menuitem', { name: 'Help' });
  await trigger.click();

  const panel = page.getByRole('menu');
  await expect(panel).toBeVisible();

  const triggerBox = await trigger.boundingBox();
  const panelBox = await panel.boundingBox();
  const viewport = page.viewportSize();
  expect(triggerBox).not.toBeNull();
  expect(panelBox).not.toBeNull();
  expect(viewport).not.toBeNull();
  if (!triggerBox || !panelBox || !viewport) return;

  // Regression: the last menu used to anchor its panel to its right edge, which
  // pushed the panel off the left side of the window.
  expect(panelBox.x).toBeGreaterThanOrEqual(triggerBox.x);
  expect(panelBox.x + panelBox.width).toBeLessThanOrEqual(viewport.width);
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
  await createTab(page);

  await expect(page.getByTestId('editor-workspace')).toBeVisible();
  await expect(page.getByTestId('status-bar')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Untitled note' })).toBeVisible();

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

test('edits, formats, and round-trips through plain-text mode', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  const status = page.getByTestId('status-bar');

  await editor.click();
  await page.keyboard.type('Hello world');
  await expect(status).toContainText('Ln 1, Col 12');
  await expect(status).toContainText('Words 2');
  await expect(status).toContainText('Characters 11');

  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+B');
  await page.keyboard.press('Control+I');
  await page.keyboard.press('Control+U');
  await expect(page.locator('.ProseMirror strong')).toHaveText('Hello world');
  await expect(page.locator('.ProseMirror em')).toHaveText('Hello world');
  await expect(page.locator('.ProseMirror u')).toHaveText('Hello world');
  await expect(page.getByRole('button', { name: 'Bold' })).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Plain' }).click();
  const plain = page.getByRole('textbox', { name: 'Plain-text editor' });
  await expect(plain).toHaveValue('Hello world');
  await plain.fill('Hello plain world');
  await expect(status).toContainText('Words 3');

  await page.getByRole('button', { name: 'Rich' }).click();
  await expect(editor).toHaveText('Hello plain world');
  await expect(page.locator('.ProseMirror strong')).toHaveText('Hello plain world');
  await expect(status).toContainText('Characters 17');

  await page.keyboard.press('Control+Z');
  await expect(editor).toHaveText('Hello world');
  await expect(page.locator('.ProseMirror strong')).toHaveText('Hello world');
  await page.keyboard.press('Control+Y');
  await expect(editor).toHaveText('Hello plain world');
});

test('applies headings, lists, and inline marks from the toolbar', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });

  await editor.click();
  await page.keyboard.type('Title');
  await page.keyboard.press('Control+A');
  await page.getByRole('combobox', { name: 'Paragraph style' }).selectOption('h2');
  await expect(page.locator('.ProseMirror h2')).toHaveText('Title');

  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('First item');
  await page.getByRole('button', { name: 'Bulleted list' }).click();
  await expect(page.locator('.ProseMirror ul li')).toContainText('First item');

  await page.keyboard.press('Control+A');
  await page.getByRole('button', { name: 'Strikethrough' }).click();
  await expect(page.locator('.ProseMirror s', { hasText: 'First item' })).toContainText(
    'First item',
  );
  await page.getByRole('button', { name: 'Underline' }).click();
  await expect(page.locator('.ProseMirror u', { hasText: 'First item' })).toContainText(
    'First item',
  );
});

test('applies a text colour and clears it from the palette', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('Tinted');
  await page.keyboard.press('Control+A');

  // The panel lists the colours and a crossed-out "no colour" as equal choices.
  await page.getByRole('button', { name: 'Text colour' }).click();
  await expect(page.getByRole('dialog', { name: 'Text colour options' })).toBeVisible();
  await page.getByRole('button', { name: 'Text colour: Blue' }).click();
  await expect(page.locator('.ProseMirror span[style*="color"]')).toHaveText('Tinted');
  await expect(page.locator('.ProseMirror span[style*="color"]')).toHaveCSS(
    'color',
    'rgb(29, 78, 216)',
  );

  await page.getByRole('button', { name: 'Text colour' }).click();
  await expect(page.getByRole('button', { name: 'Text colour: Blue' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await page.getByRole('button', { name: 'No text colour' }).click();
  await expect(page.locator('.ProseMirror span[style*="color"]')).toHaveCount(0);
  await expect(page.locator('.ProseMirror')).toHaveText('Tinted');
});

test('keeps a highlight and clears it from the palette', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('Marked');
  await page.keyboard.press('Control+A');

  await page.getByRole('button', { name: 'Highlight colour' }).click();
  await page.getByRole('button', { name: 'Highlight colour: Green' }).click();
  await expect(page.locator('.ProseMirror span[style*="background-color"]')).toHaveText('Marked');

  await page.getByRole('button', { name: 'Highlight colour' }).click();
  await page.getByRole('button', { name: 'No highlight colour' }).click();
  await expect(page.locator('.ProseMirror span[style*="background-color"]')).toHaveCount(0);
});

test('finds and replaces in rich-text mode', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('alpha beta alpha');

  await page.keyboard.press('Control+f');
  await expect(page.getByTestId('find-bar')).toBeVisible();
  await page.getByLabel('Find text').fill('alpha');
  await expect(page.getByTestId('find-count')).toHaveText('1 of 2');
  await expect(page.locator('.search-match')).toHaveCount(2);

  await page.getByLabel('Find text').press('Enter');
  await expect(page.getByTestId('find-count')).toHaveText('2 of 2');

  await page.getByRole('button', { name: 'Show replace' }).click();
  await page.getByLabel('Replace with').fill('omega');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(editor).toHaveText('omega beta omega');
  await expect(page.getByRole('status')).toContainText('Replaced 2 occurrences');

  await page.keyboard.press('Escape');
  await expect(page.getByTestId('find-bar')).toHaveCount(0);
});

test('replaces matches in plain-text mode with native undo', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  await page.getByRole('button', { name: 'Plain' }).click();
  const textarea = page.getByRole('textbox', { name: 'Plain-text editor' });
  await textarea.fill('alpha beta alpha');

  await page.keyboard.press('Control+h');
  await page.getByLabel('Find text').fill('alpha');
  await expect(page.locator('.search-highlight')).toHaveCount(1);
  await expect(page.locator('.active-highlight')).toHaveCount(1);
  await page.getByLabel('Replace with').fill('omega');
  await page.getByRole('button', { name: 'Replace all' }).click();
  await expect(textarea).toHaveValue('omega beta omega');

  await page.keyboard.press('Control+z');
  await expect(textarea).toHaveValue('alpha beta alpha');
});

test('opens the link dialog, rejects unsafe schemes, and applies a safe link', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });

  await editor.click();
  await page.keyboard.type('LiNote link');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+K');

  const dialog = page.getByRole('dialog', { name: 'Insert link' });
  await expect(dialog).toBeVisible();
  await page.getByLabel('Link URL').fill('javascript:alert(1)');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('alert')).toContainText('valid http, https, or mailto');
  await expect(page).toHaveURL(/127\.0\.0\.1:4173\/$/);

  await page.getByLabel('Link URL').fill('example.com');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.locator('.ProseMirror a')).toHaveAttribute('href', 'https://example.com/');

  await page.getByRole('button', { name: 'Plain' }).click();
  await page.getByRole('button', { name: 'Rich' }).click();
  await expect(page.locator('.ProseMirror a')).toHaveAttribute('href', 'https://example.com/');
});

test('keeps independent documents per tab', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('First tab');

  await createRichTab(page);
  await page.keyboard.type('Second tab');
  await expect(editor).toHaveText('Second tab');

  await page
    .getByRole('tab', { name: /^Untitled note/ })
    .first()
    .click();
  await expect(editor).toHaveText('First tab');
  await expect(page.getByTestId('status-bar')).toContainText('Words 2');
});

test('enables menu undo for rich editing and disables it in plain mode', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('menu undo');

  await page.getByRole('menuitem', { name: 'Edit' }).click();
  const undo = page.getByRole('menuitem', { name: /^Undo/ });
  await expect(undo).toBeEnabled();
  await undo.click();
  await expect(editor).toHaveText('');

  await page.getByRole('button', { name: 'Plain' }).click();
  await page.getByRole('menuitem', { name: 'Edit' }).click();
  await expect(page.getByRole('menuitem', { name: /^Undo/ })).toBeDisabled();
});

test('supports list keyboard shortcuts', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });

  await editor.click();
  await page.keyboard.type('List item');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+Shift+8');
  await expect(page.locator('.ProseMirror ul li')).toContainText('List item');

  await page.keyboard.press('Control+Z');
  await page.keyboard.press('Control+Shift+7');
  await expect(page.locator('.ProseMirror ol li')).toContainText('List item');
});

test('changes editor zoom from the View menu', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  const status = page.getByTestId('status-bar');

  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitem', { name: /^Zoom in/ }).click();
  await expect(status).toContainText('110%');

  await page.getByRole('menuitem', { name: 'View' }).click();
  await page.getByRole('menuitem', { name: /^Reset zoom/ }).click();
  await expect(status).toContainText('100%');
});

test('persists note content and restores the workspace after reload', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('Persisted note content');
  await page.keyboard.press('Control+A');
  await page.keyboard.press('Control+B');
  await waitForSaved(page);

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Untitled note' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toHaveText(
    'Persisted note content',
  );
  await expect(page.locator('.ProseMirror strong')).toHaveText('Persisted note content');
  await expect(page.getByTestId('status-bar')).toContainText('Saved');
});

test('renames notes, reorders tabs, and restores the order', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  await createTab(page);

  const tabs = page.getByRole('tab', { name: /^Untitled note/ });
  await tabs.nth(0).dblclick();
  await page.getByLabel('Note title').fill('Alpha');
  await page.getByLabel('Note title').press('Enter');
  await expect(page.getByRole('tab', { name: 'Alpha' })).toBeVisible();

  await page.getByRole('tab', { name: /^Untitled note/ }).dblclick();
  await page.getByLabel('Note title').fill('Beta');
  await page.getByLabel('Note title').press('Enter');
  await expect(page.getByRole('tab', { name: 'Beta' })).toBeVisible();

  await page.getByRole('tab', { name: 'Alpha' }).dragTo(page.getByRole('tab', { name: 'Beta' }), {
    targetPosition: { x: 150, y: 12 },
  });
  await expect(page.locator('.tab-title')).toHaveText(['Beta', 'Alpha']);

  await page.reload();
  await expect(page.locator('.tab-title')).toHaveText(['Beta', 'Alpha']);
  await expect(page.getByRole('tab', { name: 'Beta' })).toHaveAttribute('aria-selected', 'true');
});

test('moves tabs with the keyboard alternative', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  await createTab(page);

  await page.keyboard.press('Control+Shift+PageUp');
  await expect(page.locator('.tab-title')).toHaveText(['Untitled note', 'Untitled note']);
  await expect(page.getByRole('tab', { name: /^Untitled note/ }).first()).toHaveAttribute(
    'aria-selected',
    'true',
  );
});

test('closes with middle click and restores content through Undo', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('Recoverable text');
  await waitForSaved(page);

  await page.getByRole('tab', { name: 'Untitled note' }).click({ button: 'middle' });
  await expect(page.getByText(/Closed “Untitled note”/)).toBeVisible();
  await expect(page.getByRole('tab', { name: /^Untitled note/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('tab', { name: /^Untitled note/ })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toHaveText(
    'Recoverable text',
  );
});

test('restores the plain editing mode after reload', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  await page.getByRole('button', { name: 'Plain' }).click();
  const plain = page.getByRole('textbox', { name: 'Plain-text editor' });
  await plain.fill('Plain persisted mode');
  await waitForSaved(page);

  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Plain-text editor' })).toHaveValue(
    'Plain persisted mode',
  );
  await expect(page.getByTestId('status-bar')).toContainText('Plain text');
});

test('handles tab overflow without widening the window', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 480 });
  await page.goto('/');

  for (let index = 0; index < 8; index += 1) {
    await page.getByTestId('tab-bar').getByRole('button', { name: 'New tab' }).click();
  }
  await expect(page.getByRole('tab')).toHaveCount(8);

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
