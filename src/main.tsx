import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './Root';
import './ui/styles/tokens.css';
import './ui/styles/base.css';

const container = document.getElementById('root');
if (!container) {
  throw new Error('LiNote could not find the application root element');
}

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
