import { AlignLeft, Pilcrow } from 'lucide-react';
import type { EditingMode } from '../workspace/useWorkspace';

interface ModeSwitchProps {
  readonly mode: EditingMode;
  readonly disabled?: boolean;
  readonly onChange: (mode: EditingMode) => void;
}

export function ModeSwitch({ mode, disabled, onChange }: ModeSwitchProps) {
  return (
    <div className="mode-switch" role="group" aria-label="Editing mode">
      <button
        type="button"
        className="mode-switch-button"
        aria-pressed={mode === 'rich'}
        disabled={disabled}
        title="Rich-text mode"
        onClick={() => onChange('rich')}
      >
        <Pilcrow size={13} aria-hidden="true" />
        <span>Rich</span>
      </button>
      <button
        type="button"
        className="mode-switch-button"
        aria-pressed={mode === 'plain'}
        disabled={disabled}
        title="Plain-text mode"
        onClick={() => onChange('plain')}
      >
        <AlignLeft size={13} aria-hidden="true" />
        <span>Plain</span>
      </button>
    </div>
  );
}
