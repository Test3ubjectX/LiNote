import { useEffect, useState, useSyncExternalStore } from 'react';
import { getFileService } from '../../lib/files';
import { declineFileInteractions } from '../../lib/files/interactions';
import type { FileInteractions } from '../../lib/files/interactions';
import type { FileService } from '../../lib/files/types';
import { getWorkspaceRepository } from '../../lib/persistence';
import type { WorkspaceRepository } from '../../lib/persistence/repository';
import type { PendingCloseRecord } from '../../lib/persistence/types';
import type { EditorSession, ModeSwitchResult, WorkspaceTab } from './workspaceController';
import { WorkspaceController } from './workspaceController';

export type { EditingMode } from '../../lib/persistence/types';
export type { EditorSession, WorkspaceTab } from './workspaceController';

export interface WorkspaceState {
  readonly ready: boolean;
  readonly loadingError: string | null;
  readonly tabs: readonly WorkspaceTab[];
  readonly activeTabId: string | null;
  readonly activeTab: WorkspaceTab | null;
  readonly pendingCloses: readonly PendingCloseRecord[];
  readonly closeRetentionMs: number;
  readonly recoveryWarnings: readonly string[];
  readonly lastError: string | null;
  readonly notice: string | null;
  readonly addTab: () => Promise<boolean>;
  readonly openFile: () => Promise<boolean>;
  readonly openPaths: (paths: readonly string[]) => Promise<boolean>;
  readonly importFile: () => Promise<boolean>;
  readonly saveActiveTab: (saveAs?: boolean) => Promise<boolean>;
  readonly closeTab: (id: string) => Promise<void>;
  readonly closeOtherTabs: (id: string) => Promise<void>;
  readonly closeTabsToRight: (id: string) => Promise<void>;
  readonly renameTab: (id: string, title: string) => Promise<boolean>;
  readonly reorderTabs: (orderedIds: string[]) => Promise<void>;
  readonly undoClose: (pendingId: string) => Promise<void>;
  readonly selectTab: (id: string) => Promise<void>;
  readonly updateEditorState: (state: EditorSession['state'], documentChanged: boolean) => void;
  readonly setDraft: (draft: string) => void;
  readonly setPlainSelection: (anchor: number, head: number) => void;
  readonly setScrollTop: (offset: number) => void;
  readonly switchMode: (target: 'rich' | 'plain') => ModeSwitchResult;
  readonly setDefaultEditingMode: (mode: 'rich' | 'plain') => void;
  readonly setZoom: (value: number) => void;
  readonly zoomIn: () => void;
  readonly zoomOut: () => void;
  readonly resetZoom: () => void;
  readonly dismissWarnings: () => void;
  readonly flushAll: () => Promise<boolean>;
  readonly suspendPersistence: () => void;
  readonly resumePersistence: () => void;
}

export interface WorkspaceOptions {
  readonly fileService?: FileService;
  readonly interactions?: FileInteractions;
}

export function useWorkspace(
  repository: WorkspaceRepository = getWorkspaceRepository(),
  options: WorkspaceOptions = {},
): WorkspaceState {
  const [controller] = useState(
    () =>
      new WorkspaceController(
        repository,
        options.fileService ?? getFileService(),
        options.interactions ?? declineFileInteractions,
      ),
  );
  const snapshot = useSyncExternalStore(
    controller.subscribe,
    controller.getSnapshot,
    controller.getSnapshot,
  );

  useEffect(() => {
    controller.start();
    return () => controller.dispose();
  }, [controller]);

  return {
    ...snapshot,
    addTab: () => controller.createTab(),
    openFile: () => controller.openFile(),
    openPaths: (paths) => controller.openPaths(paths),
    importFile: () => controller.importFile(),
    saveActiveTab: (saveAs = false) => controller.saveActiveTab(saveAs),
    closeTab: (id) => controller.closeTab(id),
    closeOtherTabs: (id) => controller.closeOtherTabs(id),
    closeTabsToRight: (id) => controller.closeTabsToRight(id),
    renameTab: (id, title) => controller.renameTab(id, title),
    reorderTabs: (ids) => controller.reorderTabs(ids),
    undoClose: (pendingId) => controller.undoClose(pendingId),
    selectTab: (id) => controller.selectTab(id),
    updateEditorState: (state, documentChanged) =>
      controller.updateEditorState(state, documentChanged),
    setDraft: (draft) => controller.setDraft(draft),
    setPlainSelection: (anchor, head) => controller.setPlainSelection(anchor, head),
    setScrollTop: (offset) => controller.setScrollTop(offset),
    switchMode: (target) => controller.switchMode(target),
    setDefaultEditingMode: (mode) => controller.setDefaultEditingMode(mode),
    setZoom: (value) => controller.setZoom(value),
    zoomIn: () => controller.zoomIn(),
    zoomOut: () => controller.zoomOut(),
    resetZoom: () => controller.resetZoom(),
    dismissWarnings: () => controller.dismissWarnings(),
    flushAll: () => controller.flushAll(),
    suspendPersistence: () => controller.suspendPersistence(),
    resumePersistence: () => controller.resumePersistence(),
  };
}
