import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root';
import { isTauriRuntime } from './lib/backend';
import { applyAppearanceToDocument, getSystemTheme } from './ui/theme/appearanceSettings';
import { loadPersistedAppearance } from './ui/theme/appearanceService';
import './ui/styles/tokens.css';
import './ui/styles/base.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('LiNote could not find the application root element');
}

// The desktop window is transparent so the shell's rounded corners show the
// desktop through them; the browser preview keeps an opaque page background.
if (isTauriRuntime()) document.documentElement.dataset['runtime'] = 'desktop';

// Load DB-backed appearance (migrating the earlier local-storage value once)
// before the first paint so the correct theme is applied without a flash.
const initialAppearance = await loadPersistedAppearance();
applyAppearanceToDocument(
  initialAppearance,
  initialAppearance.mode === 'system' ? getSystemTheme() : initialAppearance.mode,
);

createRoot(container).render(
  <StrictMode>
    <Root initialAppearance={initialAppearance} />
  </StrictMode>,
);
