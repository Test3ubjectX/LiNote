import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { BackupSummary } from '../../lib/backup';
import { BackupRestoreDialog } from './BackupRestoreDialog';

const summary: BackupSummary = {
  validated: true,
  manifest: {
    format: 'linote-backup',
    formatVersion: 1,
    createdAtMs: Date.UTC(2026, 10, 25, 12, 0, 0),
    appVersion: '0.1.0',
    schemaVersion: 3,
    databaseSha256: 'a'.repeat(64),
    databaseBytes: 42_000,
  },
};

describe('BackupRestoreDialog', () => {
  it('shows the backup metadata and warns before replacing the workspace', async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<BackupRestoreDialog summary={summary} onConfirm={onConfirm} onCancel={onCancel} />);

    const dialog = screen.getByRole('dialog', { name: 'Restore LiNote backup' });
    expect(dialog).toHaveTextContent('replaces the current LiNote internal workspace');
    expect(dialog).toHaveTextContent('LiNote version: 0.1.0');
    expect(dialog).toHaveTextContent('Database schema: 3');
    await user.click(screen.getByRole('button', { name: 'Replace workspace' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels with Escape and the Cancel button', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(<BackupRestoreDialog summary={summary} onConfirm={vi.fn()} onCancel={onCancel} />);
    await user.keyboard('{Escape}');
    expect(onCancel).toHaveBeenCalled();
  });
});
