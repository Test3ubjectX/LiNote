import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root';
import { loadPersistedAppearance } from './ui/theme/appearanceService';
import './ui/styles/tokens.css';
import './ui/styles/base.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('LiNote could not find the application root element');
}

// Load DB-backed appearance (migrating the Phase 1 local-storage value once)
// before the first paint so the correct theme is applied without a flash.
const initialAppearance = await loadPersistedAppearance();

createRoot(container).render(
  <StrictMode>
    <Root initialAppearance={initialAppearance} />
  </StrictMode>,
);
