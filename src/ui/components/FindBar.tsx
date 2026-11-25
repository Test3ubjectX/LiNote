import { useEffect, useRef } from 'react';
import {
  CaseSensitive,
  ChevronDown,
  ChevronUp,
  Replace,
  ReplaceAll,
  Search,
  WholeWord,
  X,
} from 'lucide-react';
import { IconButton } from './IconButton';

interface FindBarProps {
  readonly open: boolean;
  readonly replaceMode: boolean;
  readonly query: string;
  readonly replacement: string;
  readonly focusNonce: number;
  readonly caseSensitive: boolean;
  readonly wholeWord: boolean;
  readonly currentIndex: number;
  readonly total: number;
  readonly message: string | null;
  readonly onQueryChange: (value: string) => void;
  readonly onReplacementChange: (value: string) => void;
  readonly onToggleCaseSensitive: () => void;
  readonly onToggleWholeWord: () => void;
  readonly onNext: () => void;
  readonly onPrevious: () => void;
  readonly onToggleReplaceMode: () => void;
  readonly onReplaceCurrent: () => void;
  readonly onReplaceAll: () => void;
  readonly onClose: () => void;
}

export function FindBar({
  open,
  replaceMode,
  query,
  replacement,
  focusNonce,
  caseSensitive,
  wholeWord,
  currentIndex,
  total,
  message,
  onQueryChange,
  onReplacementChange,
  onToggleCaseSensitive,
  onToggleWholeWord,
  onNext,
  onPrevious,
  onToggleReplaceMode,
  onReplaceCurrent,
  onReplaceAll,
  onClose,
}: FindBarProps) {
  const queryRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    const input = queryRef.current;
    input?.focus();
    input?.select();
  }, [open, focusNonce]);

  // Escape must close the bar even when focus has moved out of it (for example
  // after Replace All moves focus to the editor or a button). The bubble phase
  // keeps dialogs, which stop propagation, in control.
  useEffect(() => {
    if (!open) return;
    function handleDocumentKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      onClose();
    }
    document.addEventListener('keydown', handleDocumentKey);
    return () => document.removeEventListener('keydown', handleDocumentKey);
  }, [open, onClose]);

  if (!open) return null;

  const countLabel =
    query.length === 0 ? '0 of 0' : total === 0 ? 'No matches' : `${currentIndex + 1} of ${total}`;
  const canNavigate = total > 0;

  return (
    <div className="find-bar" role="search" aria-label="Find and replace" data-testid="find-bar">
      <div className="find-row">
        <Search size={14} aria-hidden="true" className="find-icon" />
        <input
          ref={queryRef}
          className="find-input"
          type="text"
          aria-label="Find text"
          placeholder="Find"
          maxLength={2_000}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              onClose();
            } else if (event.key === 'Enter') {
              event.preventDefault();
              if (event.shiftKey) onPrevious();
              else onNext();
            }
          }}
        />
        <span className="find-count" aria-live="polite" data-testid="find-count">
          {countLabel}
        </span>
        <IconButton
          label="Previous match"
          tooltip="Previous match (Shift+Enter)"
          className="find-action"
          disabled={!canNavigate}
          onClick={onPrevious}
        >
          <ChevronUp size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Next match"
          tooltip="Next match (Enter)"
          className="find-action"
          disabled={!canNavigate}
          onClick={onNext}
        >
          <ChevronDown size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Match case"
          tooltip="Match case"
          className="find-action"
          aria-pressed={caseSensitive}
          onClick={onToggleCaseSensitive}
        >
          <CaseSensitive size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Whole words"
          tooltip="Whole words"
          className="find-action"
          aria-pressed={wholeWord}
          onClick={onToggleWholeWord}
        >
          <WholeWord size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          label={replaceMode ? 'Hide replace' : 'Show replace'}
          tooltip={replaceMode ? 'Hide replace' : 'Show replace'}
          className="find-action"
          aria-pressed={replaceMode}
          onClick={onToggleReplaceMode}
        >
          <Replace size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          label="Close find"
          tooltip="Close (Escape)"
          className="find-action"
          onClick={onClose}
        >
          <X size={15} aria-hidden="true" />
        </IconButton>
      </div>
      {replaceMode && (
        <div className="find-row find-replace-row">
          <Replace size={14} aria-hidden="true" className="find-icon" />
          <input
            className="find-input"
            type="text"
            aria-label="Replace with"
            placeholder="Replace with"
            value={replacement}
            onChange={(event) => onReplacementChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.preventDefault();
                onClose();
              } else if (event.key === 'Enter') {
                event.preventDefault();
                onReplaceCurrent();
              }
            }}
          />
          <button
            type="button"
            className="button-secondary find-replace-button"
            disabled={total === 0}
            onClick={onReplaceCurrent}
          >
            Replace
          </button>
          <button
            type="button"
            className="button-secondary find-replace-button"
            disabled={total === 0}
            onClick={onReplaceAll}
          >
            <ReplaceAll size={14} aria-hidden="true" />
            Replace all
          </button>
        </div>
      )}
      {message && (
        <p className="find-message" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
