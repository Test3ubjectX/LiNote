#!/usr/bin/env node
// Regenerates the README screenshots from the real frontend in the Chromium
// preview. The preview uses the localStorage-backed repository, so this needs no
// Tauri window and captures only the application UI, never the desktop.
//
// Usage:
//   npm run build && npm run screenshots
//
// Images land in docs/screenshots/ at 2x, so text stays sharp on GitHub's
// scaled rendering. The content is typed through the same controls a user uses;
// nothing is mocked inside the page beyond the preview repository itself.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outputDir = join(root, 'docs', 'screenshots');
const port = Number(process.env.SCREENSHOT_PORT ?? 4176);
const baseUrl = `http://127.0.0.1:${port}`;
const devOnly = 'The preview build is missing. Run `npm run build` first.';

if (!existsSync(join(root, 'dist', 'index.html'))) {
  console.error(devOnly);
  process.exit(1);
}

/** Starts `vite preview` and resolves once it answers. */
async function startPreview() {
  const child = spawn('npm', ['run', 'preview', '--', '--port', String(port), '--strictPort'], {
    cwd: root,
    stdio: 'ignore',
    detached: false,
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(baseUrl, { signal: AbortSignal.timeout(1_000) });
      if (response.ok) return child;
    } catch {
      // The server has not bound the port yet.
    }
    await new Promise((done) => setTimeout(done, 250));
  }
  child.kill('SIGTERM');
  throw new Error(`vite preview did not start on ${baseUrl}`);
}

/** Double-clicking a tab starts an inline rename; commit with Enter. */
async function renameTab(page, title) {
  await page.getByRole('tab', { selected: true }).dblclick();
  const field = page.getByRole('textbox', { name: 'Note title' });
  await field.fill(title);
  await field.press('Enter');
  await page.getByRole('tab', { name: title }).waitFor();
}

async function fillRichNote(page) {
  await page.getByTestId('tab-bar').getByRole('button', { name: 'New tab' }).click();
  await page.getByRole('button', { name: 'Rich' }).click();
  const editor = page.getByRole('textbox', { name: 'Document editor' });
  await editor.click();

  await page.getByLabel('Paragraph style').selectOption('h2');
  await page.keyboard.type('Weekend in the mountains');
  await page.keyboard.press('Enter');

  await page.keyboard.type('Pack light: one bag, ');
  await page.keyboard.press('Control+b');
  await page.keyboard.type('one notebook');
  await page.keyboard.press('Control+b');
  await page.keyboard.type(', and a good pen. The cabin has no signal, so the notes stay here.');
  await page.keyboard.press('Enter');

  await page.getByRole('button', { name: 'Bulleted list' }).click();
  await page.keyboard.type('Friday: the 06:40 train, bread and cheese for the way');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Saturday: ridge walk in the morning, the lake in the afternoon');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Sunday: write up the trip notes, home by eight');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Head torch, a third pair of socks, and the blue notebook.');

  await renameTab(page, 'Mountain weekend');

  await page.getByTestId('tab-bar').getByRole('button', { name: 'New tab' }).click();
  const plain = page.getByRole('textbox', { name: 'Plain-text editor' });
  await plain.fill('Groceries\n\n- coffee\n- oat milk\n- lemons\n- sourdough');
  await renameTab(page, 'Groceries');
  // Return to the rich note; the second tab stays visible in the strip.
  await page.getByRole('tab', { name: 'Mountain weekend' }).click();
  await page.getByTestId('status-bar').getByText('Saved').waitFor({ timeout: 10_000 });
}

async function setTheme(page, label) {
  await page.getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings' });
  await dialog.getByRole('radio', { name: label }).check();
  await page.getByRole('button', { name: 'Settings' }).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function main() {
  await mkdir(outputDir, { recursive: true });
  const server = await startPreview();
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 2,
      colorScheme: 'light',
    });
    await page.goto(baseUrl);
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await fillRichNote(page);

    await page.screenshot({ path: join(outputDir, 'linote-workspace-light-preview.png') });
    console.log('wrote linote-workspace-light-preview.png');

    await setTheme(page, 'Dark');
    await page.screenshot({ path: join(outputDir, 'linote-workspace-dark-preview.png') });
    console.log('wrote linote-workspace-dark-preview.png');

    await setTheme(page, 'Light');
    await page.setViewportSize({ width: 760, height: 520 });
    await page.screenshot({ path: join(outputDir, 'linote-workspace-narrow-preview.png') });
    console.log('wrote linote-workspace-narrow-preview.png');
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
