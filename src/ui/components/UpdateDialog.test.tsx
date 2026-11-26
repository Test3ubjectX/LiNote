import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { UpdateDialog } from './UpdateDialog';
import type { UpdateStatus } from '../../lib/backend';

function status(overrides: Partial<UpdateStatus> = {}): UpdateStatus {
  return {
    state: 'available',
    currentVersion: '0.1.0',
    latestVersion: '0.2.0',
    releaseUrl: 'https://example.org/linote/releases/tag/v0.2.0',
    releasedAt: '2026-01-02T03:04:05Z',
    notes: 'Plain-text fixes.',
    message: null,
    newlyNotified: true,
    ...overrides,
  };
}

function renderDialog(overrides: Partial<Parameters<typeof UpdateDialog>[0]> = {}) {
  const props = {
    status: status() as UpdateStatus | null,
    checking: false,
    error: null,
    onCheckNow: vi.fn(),
    onOpenRelease: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
  render(<UpdateDialog {...props} />);
  return props;
}

describe('UpdateDialog', () => {
  it('announces a newer release and offers the release page', async () => {
    const user = userEvent.setup();
    const { onOpenRelease } = renderDialog();

    expect(screen.getByText(/LiNote 0\.2\.0 is available/)).toBeInTheDocument();
    expect(screen.getByText('Plain-text fixes.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'View release page' }));
    expect(onOpenRelease).toHaveBeenCalledTimes(1);
  });

  it('offers no install action, only a link', () => {
    renderDialog();
    for (const button of screen.getAllByRole('button')) {
      expect(button).not.toHaveTextContent(/install|download/i);
    }
  });

  it('reports an up-to-date installation', () => {
    renderDialog({
      status: status({ state: 'current', latestVersion: null, releaseUrl: null, notes: null }),
    });
    expect(screen.getByText(/0\.1\.0 is the latest known release/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'View release page' })).not.toBeInTheDocument();
  });

  it('explains an unconfigured build instead of pretending to check', () => {
    renderDialog({ status: status({ state: 'unconfigured', latestVersion: null }) });
    expect(screen.getByText(/no release address configured/)).toBeInTheDocument();
  });

  it('shows a friendly failure and keeps the application usable', () => {
    renderDialog({
      status: status({
        state: 'unavailable',
        latestVersion: null,
        message: 'The update service could not be reached.',
      }),
    });
    expect(screen.getByRole('alert')).toHaveTextContent('The update service could not be reached.');
    expect(screen.getByText(/Nothing was changed/)).toBeInTheDocument();
  });

  it('re-checks on demand and disables the button while checking', () => {
    const { onCheckNow } = renderDialog({ checking: true, status: null });

    expect(screen.getByText(/Checking for a newer release/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check now' })).toBeDisabled();
    expect(onCheckNow).not.toHaveBeenCalled();
  });

  it('closes with Escape', async () => {
    const user = userEvent.setup();
    const { onClose } = renderDialog();

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
