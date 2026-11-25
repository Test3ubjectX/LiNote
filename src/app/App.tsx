import { BackendPanel } from './components/BackendPanel';
import { DatabasePanel } from './components/DatabasePanel';
import { ModeSwitchPanel } from './components/ModeSwitchPanel';

export function App() {
  return (
    <main className="app" data-testid="app-shell">
      <header className="app-header">
        <p className="eyebrow">Phase 0 · foundation and technical validation</p>
        <h1>LiNote</h1>
        <p className="lede">
          A lightweight, local-first Linux notepad. This build is a validation harness, not the
          final interface: it proves the desktop shell, the typed Rust bridge, SQLite persistence,
          and the rich/plain document model.
        </p>
      </header>

      <div className="panels">
        <BackendPanel />
        <DatabasePanel />
        <ModeSwitchPanel />
      </div>

      <footer className="app-footer">
        LiNote Phase 0 · Tauri 2 · React · ProseMirror · SQLite · nothing leaves this machine
      </footer>
    </main>
  );
}
