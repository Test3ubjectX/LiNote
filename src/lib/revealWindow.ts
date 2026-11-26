import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from './backend';

let revealed = false;

/**
 * Shows the main window after the first React commit.
 *
 * The window is created hidden (`visible: false`) because a mapped transparent
 * window paints several whole-window frames before the shell is ready: the
 * page's light background, the desktop seen through the transparency, then the
 * themed shell. Revealing after the commit shows the finished surface once.
 *
 * Rust reveals the window after a short timeout as well, so a failure here can
 * never leave the application permanently invisible.
 */
export async function revealWindow(): Promise<void> {
  if (revealed || !isTauriRuntime()) return;
  revealed = true;
  try {
    const appWindow = getCurrentWindow();
    await appWindow.show();
    await appWindow.setFocus();
  } catch {
    // The Rust startup watchdog shows the window if this call did not run.
  }
}
