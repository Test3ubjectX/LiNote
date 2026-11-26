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

test('scrolls a long plain note instead of clipping it', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  const editor = page.getByRole('textbox', { name: 'Plain-text editor' });
  await editor.fill(
    Array.from({ length: 80 }, (_, index) => `Line ${index + 1}: long note`).join('\n'),
  );

  const metrics = await page.evaluate(() => {
    const scroll = document.querySelector('.editor-scroll') as HTMLElement;
    const textarea = document.querySelector('.plain-text-editor') as HTMLTextAreaElement;
    const surface = document.querySelector('.editor-surface') as HTMLElement;
    const status = document.querySelector('.status-bar') as HTMLElement;
    scroll.scrollTop = scroll.scrollHeight;
    const style = getComputedStyle(surface);
    return {
      outerOverflow: scroll.scrollHeight - scroll.clientHeight,
      innerOverflow: textarea.scrollHeight - textarea.clientHeight,
      scrollbarGutter: scroll.offsetWidth - scroll.clientWidth,
      bottomInset: style.paddingBottom,
      sideInset: style.paddingLeft,
      lastLineGap: status.getBoundingClientRect().top - textarea.getBoundingClientRect().bottom,
    };
  });

  // The note scrolls as one document: the outer region overflows while the
  // textarea itself no longer hides lines behind its own fixed height.
  expect(metrics.outerOverflow).toBeGreaterThan(0);
  expect(metrics.innerOverflow).toBeLessThanOrEqual(1);
  expect(metrics.scrollbarGutter).toBeGreaterThan(0);
  // The last line ends level with the side inset, just above the status bar.
  expect(metrics.bottomInset).toBe(metrics.sideInset);
  expect(Math.abs(metrics.lastLineGap - parseFloat(metrics.sideInset))).toBeLessThanOrEqual(1);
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

test('opens About and the update check from the Help menu', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('menuitem', { name: 'Help' }).click();
  await page.getByRole('menuitem', { name: 'About LiNote' }).click();
  const about = page.getByTestId('about-dialog');
  await expect(about).toBeVisible();
  await expect(about.getByRole('heading', { name: 'About LiNote' })).toBeVisible();
  // The browser preview has no Rust backend, and says so instead of showing blanks.
  await expect(about.getByRole('alert')).toContainText('desktop application');
  await about.getByRole('button', { name: 'Close' }).click();
  await expect(about).toHaveCount(0);

  await page.getByRole('menuitem', { name: 'Help' }).click();
  await page.getByRole('menuitem', { name: 'Check for updates…' }).click();
  const update = page.getByTestId('update-dialog');
  await expect(update).toBeVisible();
  await expect(update.getByRole('alert')).toContainText('desktop application');
  // Notify-only: the dialog never offers to install or download anything.
  await expect(update.getByRole('button', { name: /install|download/i })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(update).toHaveCount(0);
});

test('changes theme and accent, and restores them after reload', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();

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

test('opens the settings panel from the cogwheel and exposes its choices', async ({ page }) => {
  await page.goto('/');

  await page.getByRole('button', { name: 'Settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Settings' });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole('radio', { name: 'Plain' })).toBeChecked();
  await expect(panel.getByRole('switch', { name: /Row numbers/ })).not.toBeChecked();
  const segments = await panel
    .locator('.settings-mode-options .theme-option')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().width));
  expect(segments).toHaveLength(2);
  expect(Math.abs((segments[0] ?? 0) - (segments[1] ?? 0))).toBeLessThanOrEqual(1);
  expect(segments[0] ?? 0).toBeGreaterThan(60);
  await expect(panel.getByRole('combobox', { name: 'Language' })).toBeVisible();
  await expect(panel.getByRole('button', { name: 'Spelling settings…' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
});

test('hides optional status detail from settings and restores the choice after reload', async ({
  page,
}) => {
  await page.goto('/');
  await createTab(page);
  const status = page.getByTestId('status-bar');
  await expect(status).toContainText('Ln 1, Col 1');
  await expect(status).toContainText('Words 0');
  await expect(status).toContainText('Characters 0');

  await page.getByRole('button', { name: 'Settings' }).click();
  const panel = page.getByRole('dialog', { name: 'Settings' });
  await panel.getByRole('switch', { name: /Cursor position/ }).uncheck();
  await panel.getByRole('switch', { name: /Word and character count/ }).uncheck();
  await expect(
    panel.getByRole('switch', { name: /Check for new versions automatically/ }),
  ).toBeChecked();
  await page.keyboard.press('Escape');

  await expect(status).not.toContainText('Ln 1');
  await expect(status).not.toContainText('Words');
  await expect(status).not.toContainText('Characters');
  await expect(status).toContainText('Plain text');

  await page.reload();
  await expect(page.getByTestId('status-bar')).not.toContainText('Ln 1');
});

test('opens new tabs in the default mode chosen in settings', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('radio', { name: 'Rich' }).check();
  await page.keyboard.press('Escape');

  await createTab(page);
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toBeVisible();

  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('radio', { name: 'Rich' })).toBeChecked();
  await page.keyboard.press('Escape');
});

test('draws a compact caret in plain mode and hides it on blur', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  const editor = page.getByRole('textbox', { name: 'Plain-text editor' });
  await editor.fill('first row\nsecond row');
  await editor.click();

  const caret = page.getByTestId('plain-caret');
  await expect(caret).toBeVisible();
  const metrics = await caret.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { height: rect.height, width: rect.width };
  });
  // The plain textarea's own caret is 25.5px (1.7 line box); the drawn one
  // matches the rich editor's ~20px caret.
  expect(metrics.height).toBeLessThan(24);
  expect(metrics.height).toBeGreaterThan(16);
  expect(metrics.width).toBeLessThanOrEqual(2);
  expect(await editor.evaluate((element) => getComputedStyle(element).caretColor)).toBe(
    'rgba(0, 0, 0, 0)',
  );

  // The drawn caret follows the selection, not just the text changes.
  const caretLeft = () => caret.evaluate((element) => element.getBoundingClientRect().left);
  await editor.press('Home');
  const atStart = await caretLeft();
  await editor.press('End');
  const atEnd = await caretLeft();
  expect(atEnd).toBeGreaterThan(atStart);

  await page.getByTestId('status-bar').click();
  await expect(caret).toBeHidden();
});

test('numbers every plain-mode line when row numbers are enabled', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Row numbers/ }).check();
  await page.keyboard.press('Escape');

  await createTab(page);
  await page
    .getByRole('textbox', { name: 'Plain-text editor' })
    .fill('first row\nsecond row\nthird row');

  const rows = page.locator('.plain-line[data-line-number]');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toHaveAttribute('data-line-number', '1');
  await expect(rows.nth(2)).toHaveAttribute('data-line-number', '3');
  const gutter = await page.evaluate(() => {
    const line = document.querySelector('.plain-line') as HTMLElement;
    const textarea = document.querySelector('.plain-text-editor') as HTMLElement;
    return {
      number: getComputedStyle(line, '::before').content,
      padding: getComputedStyle(textarea).paddingLeft,
    };
  });
  expect(gutter.number.replace(/"/g, '')).toBe('1');
  expect(parseFloat(gutter.padding)).toBeGreaterThan(20);
});

test('keeps the same row spacing when plain text becomes rich', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  const editor = page.getByRole('textbox', { name: 'Plain-text editor' });
  await editor.fill('row one\nrow two\nrow three');
  await editor.click();

  const plainTops = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.plain-line')).map(
      (line) => line.getBoundingClientRect().top,
    ),
  );

  await page.getByRole('button', { name: 'Rich' }).click();
  await expect(page.getByRole('textbox', { name: 'Document editor' })).toBeVisible();
  await page.waitForTimeout(200);
  const richTops = await page.evaluate(() =>
    Array.from(document.querySelectorAll('.ProseMirror > p')).map(
      (paragraph) => paragraph.getBoundingClientRect().top,
    ),
  );

  expect(richTops).toHaveLength(plainTops.length);
  const plainStep = (plainTops[1] ?? 0) - (plainTops[0] ?? 0);
  const richStep = (richTops[1] ?? 0) - (richTops[0] ?? 0);
  expect(Math.abs(richStep - plainStep)).toBeLessThanOrEqual(1);
});

test('numbers rich-mode paragraphs and keeps them level with the text', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Row numbers/ }).check();
  await page.keyboard.press('Escape');

  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('First paragraph');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraph');

  const numbers = page.locator('.rich-line-numbers span');
  await expect(numbers).toHaveCount(2);
  await expect(numbers.nth(0)).toHaveText('1');
  await expect(numbers.nth(1)).toHaveText('2');
  const offsets = await page.evaluate(() => {
    const spans = Array.from(document.querySelectorAll('.rich-line-numbers span'));
    return spans.map((span) => parseFloat((span as HTMLElement).style.top));
  });
  expect(offsets[1]).toBeGreaterThan(offsets[0] ?? 0);
});

test('draws rich row numbers in the same frame as a mode switch', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByRole('switch', { name: /Row numbers/ }).check();
  await page.keyboard.press('Escape');

  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('First paragraph');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraph');
  await expect(page.locator('.rich-line-numbers span')).toHaveCount(2);

  await page.getByRole('button', { name: 'Plain' }).click();
  await expect(page.getByRole('textbox', { name: 'Plain-text editor' })).toBeVisible();

  // Sample painted frames: deferring the gutter measurement to a frame left
  // the gutter empty until after paint, which read as the numbers flickering
  // in whenever the rich editor remounted.
  const emptyRichFrames = await page.evaluate(async () => {
    let emptyFrames = 0;
    let running = true;
    const tick = () => {
      const surface = document.querySelector('.editor-surface');
      if (
        surface?.getAttribute('data-mode') === 'rich' &&
        document.querySelectorAll('.rich-line-numbers span').length === 0
      ) {
        emptyFrames += 1;
      }
      if (running) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    const richButton = Array.from(
      document.querySelectorAll<HTMLButtonElement>('.mode-switch-button'),
    ).find((button) => button.textContent?.trim() === 'Rich');
    richButton?.click();
    await new Promise((resolve) => setTimeout(resolve, 250));
    running = false;
    return emptyFrames;
  });
  expect(emptyRichFrames).toBe(0);
  await expect(page.locator('.rich-line-numbers span')).toHaveCount(2);
});

test('zooms with Ctrl+wheel', async ({ page }) => {
  await page.goto('/');
  await createTab(page);
  const editor = page.getByRole('textbox', { name: 'Plain-text editor' });
  await editor.click();
  await expect(page.getByTestId('status-bar')).toContainText('100%');

  const box = await page.locator('.editor-scroll').boundingBox();
  if (!box) throw new Error('Expected the editor region');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -160);
  await page.keyboard.up('Control');

  await expect(page.getByTestId('status-bar')).toContainText('110%');
});

test('rounds the application edges', async ({ page }) => {
  await page.goto('/');
  const radius = await page.evaluate(
    () => getComputedStyle(document.querySelector('.app-shell') as HTMLElement).borderRadius,
  );
  expect(parseFloat(radius)).toBeGreaterThanOrEqual(12);
});

test('releases the toolbar select focus ring when clicking away', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const select = page.locator('select[aria-label="Paragraph style"]');
  await select.focus();
  await expect(select).toBeFocused();

  await page.getByTestId('tab-bar').click({ position: { x: 8, y: 8 } });
  await expect(select).not.toBeFocused();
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

test('clears character formatting while keeping the block style', async ({ page }) => {
  await page.goto('/');
  await createRichTab(page);
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();
  await page.keyboard.type('Styled heading');
  await page.keyboard.press('Control+A');
  await page.getByRole('combobox', { name: 'Paragraph style' }).selectOption('h2');
  await page.getByRole('button', { name: 'Bold', exact: true }).click();
  await expect(page.locator('.ProseMirror h2 strong')).toHaveText('Styled heading');

  await page.getByRole('button', { name: 'Clear formatting' }).click();
  await expect(page.locator('.ProseMirror h2')).toHaveText('Styled heading');
  await expect(page.locator('.ProseMirror strong')).toHaveCount(0);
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

test('keeps the technical validation harness at the prototype route', async ({ page }) => {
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
