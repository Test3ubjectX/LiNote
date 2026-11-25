import { ApplicationShell } from '../ui/components/ApplicationShell';
import { ThemeProvider } from '../ui/theme/ThemeProvider';
import type { AppearancePreferences } from '../ui/theme/appearanceSettings';

export function App({ initialAppearance }: { initialAppearance?: AppearancePreferences } = {}) {
  return (
    <ThemeProvider {...(initialAppearance ? { initialPreferences: initialAppearance } : {})}>
      <ApplicationShell />
    </ThemeProvider>
  );
}
