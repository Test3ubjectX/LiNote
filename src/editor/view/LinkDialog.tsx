import { useEffect, useId, useRef, useState } from 'react';
import { normalizeLinkHref } from '../model/links';

interface LinkDialogProps {
  readonly open: boolean;
  readonly initialHref: string | null;
  readonly onApply: (href: string) => void;
  readonly onRemove: () => void;
  readonly onClose: () => void;
}

type OpenLinkDialogProps = Omit<LinkDialogProps, 'open'>;

export function LinkDialog({ open, ...props }: LinkDialogProps) {
  if (!open) return null;
  return <OpenLinkDialog {...props} />;
}

/** Mounted only while open, so its draft URL and errors reset on each opening. */
function OpenLinkDialog({ initialHref, onApply, onRemove, onClose }: OpenLinkDialogProps) {
  const [value, setValue] = useState(initialHref ?? '');
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const errorId = useId();

  useEffect(() => {
    const input = inputRef.current;
    input?.focus();
    input?.select();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;

      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>('input, button:not(:disabled)') ?? [],
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function submit() {
    const href = normalizeLinkHref(value);
    if (!href) {
      setError('Enter a valid http, https, or mailto link.');
      return;
    }
    onApply(href);
  }

  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="link-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={error ? errorId : undefined}
      >
        <h2 id={titleId} className="link-dialog-title">
          {initialHref ? 'Edit link' : 'Insert link'}
        </h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="link-dialog-label" htmlFor="linote-link-url">
            Link URL
          </label>
          <input
            id="linote-link-url"
            ref={inputRef}
            className="link-dialog-input"
            type="text"
            inputMode="url"
            placeholder="https://example.com"
            value={value}
            aria-invalid={error ? 'true' : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              if (error) setError(null);
            }}
          />
          {error && (
            <p className="link-dialog-error" id={errorId} role="alert">
              {error}
            </p>
          )}
          <p className="link-dialog-hint">Only http, https, and mailto links are allowed.</p>
          <div className="link-dialog-actions">
            {initialHref && (
              <button type="button" className="button-secondary" onClick={onRemove}>
                Remove link
              </button>
            )}
            <span className="link-dialog-spacer" />
            <button type="button" className="button-secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="button-primary">
              Apply
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
