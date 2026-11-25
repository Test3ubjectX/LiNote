import { useState } from 'react';
import {
  applyPlainTextEdit,
  createSampleDocument,
  projectDocument,
  renderDocumentToHtml,
  serializeDocument,
} from '../../editor/model/document';
import { createEditingState, redoEdit, replaceDocument, undoEdit } from '../../editor/editingState';

type Mode = 'rich' | 'plain';

export function ModeSwitchPanel() {
  const [state, setState] = useState(() => createEditingState(createSampleDocument()));
  const [mode, setMode] = useState<Mode>('rich');
  const [plainText, setPlainText] = useState(() => projectDocument(state.doc));
  const [status, setStatus] = useState(
    'Rich mode edits the canonical document. Switch to plain mode to inspect its projection.',
  );

  function switchMode() {
    if (mode === 'rich') {
      setPlainText(projectDocument(state.doc));
      setMode('plain');
      setStatus('Plain mode shows a projection. The canonical document has not changed.');
      return;
    }

    try {
      const reconciled = applyPlainTextEdit(state.doc, plainText);
      setState(replaceDocument(state, reconciled));
      setMode('rich');
      setStatus(
        'Plain-text edits were reconciled into the canonical document. Undo restores the previous version.',
      );
    } catch (cause) {
      setStatus(
        cause instanceof Error ? cause.message : 'The plain-text edits could not be applied.',
      );
    }
  }

  function applyEdits() {
    try {
      const reconciled = applyPlainTextEdit(state.doc, plainText);
      setState(replaceDocument(state, reconciled));
      setStatus('Edits applied to the canonical document. Formatting on unchanged text remains.');
    } catch (cause) {
      setStatus(
        cause instanceof Error ? cause.message : 'The plain-text edits could not be applied.',
      );
    }
  }

  function undo() {
    const next = undoEdit(state);
    if (!next) {
      setStatus('Nothing to undo.');
      return;
    }
    setState(next);
    setPlainText(projectDocument(next.doc));
    setStatus('Undo restored the previous canonical document.');
  }

  function redo() {
    const next = redoEdit(state);
    if (!next) {
      setStatus('Nothing to redo.');
      return;
    }
    setState(next);
    setPlainText(projectDocument(next.doc));
    setStatus('Redo reapplied the change.');
  }

  return (
    <section className="card" aria-labelledby="editor-heading" data-testid="editor-panel">
      <header className="card-header">
        <h2 id="editor-heading">Editor architecture prototype</h2>
        <span className={mode === 'rich' ? 'badge badge-ok' : 'badge badge-alt'}>
          {mode === 'rich' ? 'Rich mode' : 'Plain mode'}
        </span>
      </header>

      <p className="muted">
        The canonical ProseMirror document stays intact while plain mode edits a text projection.
        Switching back reconciles edits using a documented, deterministic policy.
      </p>

      <div className="row">
        <button type="button" onClick={switchMode} className="primary">
          Switch to {mode === 'rich' ? 'plain' : 'rich'} mode
        </button>
        <button type="button" onClick={applyEdits} disabled={mode !== 'plain'}>
          Apply plain-text edits
        </button>
        <button type="button" onClick={undo}>
          Undo
        </button>
        <button type="button" onClick={redo}>
          Redo
        </button>
      </div>

      <p className="status" role="status" data-testid="mode-status">
        {status}
      </p>

      <div className="editor-split">
        <div>
          <h3>{mode === 'plain' ? 'Plain-text projection (editable)' : 'Plain-text projection'}</h3>
          {mode === 'plain' ? (
            <textarea
              aria-label="Plain-text projection"
              data-testid="plain-editor"
              value={plainText}
              rows={10}
              onChange={(event) => setPlainText(event.target.value)}
            />
          ) : (
            <pre className="plain-preview" data-testid="plain-preview">
              {projectDocument(state.doc)}
            </pre>
          )}
        </div>
        <div>
          <h3>Canonical document (read-only)</h3>
          <div
            className="rich-preview"
            data-testid="rich-preview"
            // The renderer escapes all text and drops unsafe link protocols.
            dangerouslySetInnerHTML={{ __html: renderDocumentToHtml(state.doc) }}
          />
        </div>
      </div>

      <details className="envelope">
        <summary>View canonical document JSON</summary>
        <pre>{serializeDocument(state.doc)}</pre>
      </details>
    </section>
  );
}
