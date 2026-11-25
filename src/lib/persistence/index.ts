import { isTauriRuntime } from '../backend';
import { createPreviewRepository } from './previewRepository';
import { tauriRepository } from './tauriRepository';
import type { WorkspaceRepository } from './repository';

let repository: WorkspaceRepository | null = null;

/**
 * The native app uses SQLite through Tauri. Browser preview and component tests
 * use the localStorage-backed preview repository; that fallback is never the
 * production source of truth.
 */
export function getWorkspaceRepository(): WorkspaceRepository {
  if (!repository) {
    repository = isTauriRuntime() ? tauriRepository : createPreviewRepository();
  }
  return repository;
}

export function setWorkspaceRepositoryForTests(next: WorkspaceRepository | null): void {
  repository = next;
}

export type { WorkspaceRepository } from './repository';
