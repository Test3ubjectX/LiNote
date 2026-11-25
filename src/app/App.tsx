import { ApplicationShell } from '../ui/components/ApplicationShell';
import { ThemeProvider } from '../ui/theme/ThemeProvider';

export function App() {
  return (
    <ThemeProvider>
      <ApplicationShell />
    </ThemeProvider>
  );
}
