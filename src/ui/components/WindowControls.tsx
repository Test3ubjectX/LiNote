import { useEffect, useState } from 'react';
import { Copy, Minus, Square, X } from 'lucide-react';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { isTauriRuntime } from '../../lib/backend';

/** The edge or corner a resize drag starts from; mirrors the Tauri direction union. */
export type ResizeDirection =
  'North' | 'South' | 'East' | 'West' | 'NorthEast' | 'NorthWest' | 'SouthEast' | 'SouthWest';

/**
 * The window operations the chrome needs. Narrowed from the Tauri `Window` so the
 * component can be tested without a running desktop shell.
 */
export interface WindowHandle {
  minimize(): Promise<void>;
  toggleMaximize(): Promise<void>;
  close(): Promise<void>;
  isMaximized(): Promise<boolean>;
  onResized(handler: () => void): Promise<() => void>;
  startResizeDragging(direction: ResizeDirection): Promise<void>;
}

interface WindowControlsProps {
  /** Injection seam for tests; resolved from the Tauri runtime by default. */
  readonly appWindow?: WindowHandle | null;
}

const RESIZE_EDGES: ReadonlyArray<{ direction: ResizeDirection; className: string }> = [
  { direction: 'North', className: 'window-resize-north' },
  { direction: 'South', className: 'window-resize-south' },
  { direction: 'East', className: 'window-resize-east' },
  { direction: 'West', className: 'window-resize-west' },
  { direction: 'NorthEast', className: 'window-resize-north-east' },
  { direction: 'NorthWest', className: 'window-resize-north-west' },
  { direction: 'SouthEast', className: 'window-resize-south-east' },
  { direction: 'SouthWest', className: 'window-resize-south-west' },
];

function resolveWindow(): WindowHandle | null {
  if (!isTauriRuntime()) return null;
  return getCurrentWindow() as unknown as WindowHandle;
}

/**
 * Window controls for the undecorated main window. LiNote draws its own title bar
 * area inside the tab strip, so KDE (and every other compositor) cannot supply the
 * minimise/maximise/close buttons or resize borders: both are provided here.
 *
 * The resize edges are fixed overlays; they are rendered from inside the tab bar
 * because they are positioned against the viewport and do not affect its layout.
 */
export function WindowControls({ appWindow }: WindowControlsProps = {}) {
  const [handle] = useState<WindowHandle | null>(() =>
    appWindow === undefined ? resolveWindow() : appWindow,
  );
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const win = handle;
    if (!win) return;
    let disposed = false;
    let unlisten: (() => void) | undefined;

    const sync = () => {
      void win
        .isMaximized()
        .then((value) => {
          if (!disposed) setMaximized(value);
        })
        .catch(() => undefined);
    };

    sync();
    void win
      .onResized(sync)
      .then((cleanup) => {
        if (disposed) cleanup();
        else unlisten = cleanup;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unlisten?.();
    };
  }, [handle]);

  if (!handle) return null;
  const win = handle;

  function run(action: () => Promise<void>) {
    void action().catch(() => undefined);
  }

  return (
    <>
      <div className="window-controls">
        <button
          type="button"
          className="window-control"
          aria-label="Minimise window"
          title="Minimise"
          onClick={() => run(() => win.minimize())}
        >
          <Minus size={13} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="window-control"
          aria-label={maximized ? 'Restore window' : 'Maximise window'}
          title={maximized ? 'Restore' : 'Maximise'}
          onClick={() => run(() => win.toggleMaximize())}
        >
          {maximized ? (
            <Copy size={12} aria-hidden="true" />
          ) : (
            <Square size={12} aria-hidden="true" />
          )}
        </button>
        <button
          type="button"
          className="window-control window-control-close"
          aria-label="Close window"
          title="Close"
          onClick={() => run(() => win.close())}
        >
          <X size={14} aria-hidden="true" />
        </button>
      </div>

      {!maximized && (
        // The drag attribute is disabled here: otherwise a press on an edge would
        // also start moving the window, competing with the resize drag.
        <div className="window-resize" aria-hidden="true" data-tauri-drag-region="false">
          {RESIZE_EDGES.map((edge) => (
            <div
              key={edge.direction}
              className={`window-resize-edge ${edge.className}`}
              data-tauri-drag-region="false"
              onPointerDown={() => run(() => win.startResizeDragging(edge.direction))}
            />
          ))}
        </div>
      )}
    </>
  );
}
