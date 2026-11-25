import { BackendPanel } from '../app/components/BackendPanel';
import { DatabasePanel } from '../app/components/DatabasePanel';
import { ModeSwitchPanel } from '../app/components/ModeSwitchPanel';
import './prototype.css';

/**
 * Phase 0 validation harness, preserved for regression work at `#/prototype`.
 * It is deliberately separate from the Phase 1 application shell and does not
 * ship in the default route's component tree.
 */
export function PrototypePage() {
  return (
    <main className="prototype-page" data-testid="prototype-page">
      <header className="prototype-header">
        <p className="prototype-eyebrow">Phase 0 · technical validation</p>
        <h1>LiNote document prototype</h1>
        <p className="prototype-lede">
          The canonical ProseMirror document, SQLite bridge, and typed Rust backend remain available
          here for development. The main interface lives at the application root.
        </p>
        <a className="prototype-link" href="#">
          Back to the application shell
        </a>
      </header>

      <div className="prototype-panels">
        <BackendPanel />
        <DatabasePanel />
        <ModeSwitchPanel />
      </div>
    </main>
  );
}
