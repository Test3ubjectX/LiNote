/* eslint-disable react-refresh/only-export-components -- the dialog hook and its prompt component are one unit */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { FileFormat, FormattingLoss } from '../../editor/formats';
import type { CloseChoice, ConflictChoice, FileInteractions } from '../../lib/files/interactions';
import type { FileMetadata } from '../../lib/files/types';

type Prompt =
  | {
      readonly kind: 'loss';
      readonly format: FileFormat;
      readonly loss: FormattingLoss;
      readonly resolve: (proceed: boolean) => void;
    }
  | {
      readonly kind: 'overwrite';
      readonly path: string;
      readonly resolve: (proceed: boolean) => void;
    }
  | {
      readonly kind: 'conflict';
      readonly path: string;
      readonly current: FileMetadata | null;
      readonly resolve: (choice: ConflictChoice) => void;
    }
  | {
      readonly kind: 'reload';
      readonly path: string;
      readonly resolve: (proceed: boolean) => void;
    }
  | {
      readonly kind: 'close';
      readonly path: string;
      readonly resolve: (choice: CloseChoice) => void;
    };

export interface FileDialogController {
  readonly interactions: FileInteractions;
  readonly element: ReactNode;
  readonly notice: string | null;
  readonly clearNotice: () => void;
}

function baseName(path: string): string {
  const trimmed = path.replace(/[\\/]+$/, '');
  const index = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  return trimmed.slice(index + 1) || trimmed;
}

function formatLabel(format: FileFormat): string {
  return format === 'txt' ? 'plain text (.txt)' : 'Markdown (.md)';
}

function PromptDialog({
  title,
  description,
  details,
  actions,
  onCancel,
}: {
  readonly title: string;
  readonly description: string;
  readonly details?: readonly string[];
  readonly actions: readonly {
    label: string;
    primary?: boolean;
    danger?: boolean;
    run: () => void;
  }[];
  readonly onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onCancel]);

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onCancel();
      }}
    >
      <div
        className="file-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid="file-dialog"
      >
        <h2 className="file-dialog-title">{title}</h2>
        <p className="file-dialog-description">{description}</p>
        {details && details.length > 0 && (
          <ul className="file-dialog-details">
            {details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
        <div className="file-dialog-actions">
          <button ref={cancelRef} type="button" className="button-secondary" onClick={onCancel}>
            Cancel
          </button>
          {actions.map((action) => (
            <button
              key={action.label}
              type="button"
              className={
                action.danger
                  ? 'button-danger'
                  : action.primary
                    ? 'button-primary'
                    : 'button-secondary'
              }
              onClick={action.run}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * Renders the user decisions the external-save controller needs. Prompts are
 * serialised by the controller, so one dialog is active at a time.
 */
export function useFileDialogs(): FileDialogController {
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const interactions = useMemo<FileInteractions>(
    () => ({
      confirmFormattingLoss: (format, loss) =>
        new Promise<boolean>((resolve) => setPrompt({ kind: 'loss', format, loss, resolve })),
      confirmOverwrite: (path) =>
        new Promise<boolean>((resolve) => setPrompt({ kind: 'overwrite', path, resolve })),
      chooseConflict: (path, current) =>
        new Promise<ConflictChoice>((resolve) =>
          setPrompt({ kind: 'conflict', path, current, resolve }),
        ),
      confirmReload: (path) =>
        new Promise<boolean>((resolve) => setPrompt({ kind: 'reload', path, resolve })),
      chooseCloseUnsaved: (path) =>
        new Promise<CloseChoice>((resolve) => setPrompt({ kind: 'close', path, resolve })),
      notify: (message) => setNotice(message),
    }),
    [],
  );

  function cancel() {
    const active = prompt;
    if (!active) return;
    setPrompt(null);
    if (active.kind === 'conflict' || active.kind === 'close') active.resolve('cancel');
    else active.resolve(false);
  }

  let element: ReactNode = null;
  if (prompt?.kind === 'loss') {
    element = (
      <PromptDialog
        title="Formatting will not be saved"
        description={`Saving as ${formatLabel(prompt.format)} leaves out formatting that this format cannot store. Your LiNote note keeps all of it.`}
        details={prompt.loss.features.map(
          (feature) => `${feature} will not be included in the file`,
        )}
        onCancel={cancel}
        actions={[
          {
            label: 'Save anyway',
            primary: true,
            run: () => {
              prompt.resolve(true);
              setPrompt(null);
            },
          },
        ]}
      />
    );
  } else if (prompt?.kind === 'overwrite') {
    element = (
      <PromptDialog
        title="Replace existing file?"
        description={`“${baseName(prompt.path)}” already exists. Saving will replace its contents.`}
        onCancel={cancel}
        actions={[
          {
            label: 'Replace file',
            danger: true,
            run: () => {
              prompt.resolve(true);
              setPrompt(null);
            },
          },
        ]}
      />
    );
  } else if (prompt?.kind === 'conflict') {
    element = (
      <PromptDialog
        title="The file changed outside LiNote"
        description={`“${baseName(prompt.path)}” was modified since LiNote last opened or saved it. Choose how to continue.`}
        onCancel={cancel}
        actions={[
          {
            label: 'Reload file',
            run: () => {
              prompt.resolve('reload');
              setPrompt(null);
            },
          },
          {
            label: 'Overwrite file',
            primary: true,
            run: () => {
              prompt.resolve('overwrite');
              setPrompt(null);
            },
          },
        ]}
      />
    );
  } else if (prompt?.kind === 'reload') {
    element = (
      <PromptDialog
        title="Reload the file from disk?"
        description={`This replaces the note in LiNote with the current contents of “${baseName(prompt.path)}”. Text in LiNote that has not been saved to this file will be discarded.`}
        onCancel={cancel}
        actions={[
          {
            label: 'Reload',
            primary: true,
            run: () => {
              prompt.resolve(true);
              setPrompt(null);
            },
          },
        ]}
      />
    );
  } else if (prompt?.kind === 'close') {
    element = (
      <PromptDialog
        title="Save changes before closing?"
        description={`“${baseName(prompt.path)}” does not contain the latest changes in LiNote. Save them, discard them, or keep the tab open.`}
        onCancel={cancel}
        actions={[
          {
            label: 'Discard changes',
            danger: true,
            run: () => {
              prompt.resolve('discard');
              setPrompt(null);
            },
          },
          {
            label: 'Save',
            primary: true,
            run: () => {
              prompt.resolve('save');
              setPrompt(null);
            },
          },
        ]}
      />
    );
  }

  return {
    interactions,
    element,
    notice,
    clearNotice: () => setNotice(null),
  };
}
