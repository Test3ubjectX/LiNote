import { lazy, Suspense, useEffect, useState } from 'react';
import { App } from './app/App';
import type { AppearancePreferences } from './ui/theme/appearanceSettings';

// The technical prototype and its CSS are split out so they never load in the
// production shell's initial bundle.
const PrototypePage = lazy(() =>
  import('./dev/PrototypePage').then((module) => ({ default: module.PrototypePage })),
);

function readRoute(): 'app' | 'prototype' {
  return window.location.hash === '#/prototype' ? 'prototype' : 'app';
}

/**
 * Tiny hash switch so the technical validation harness remains reachable at
 * `#/prototype` without shipping a router dependency or surfacing developer
 * tooling in the production shell.
 */
export function Root({ initialAppearance }: { initialAppearance?: AppearancePreferences } = {}) {
  const [route, setRoute] = useState(readRoute);

  useEffect(() => {
    const update = () => setRoute(readRoute());
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);

  return route === 'prototype' ? (
    <Suspense fallback={null}>
      <PrototypePage />
    </Suspense>
  ) : (
    <App {...(initialAppearance ? { initialAppearance } : {})} />
  );
}
