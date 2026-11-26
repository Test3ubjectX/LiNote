import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { AboutDialog } from './AboutDialog';
import type { AppInfo } from '../../lib/backend';

const INFO: AppInfo = {
  name: 'LiNote',
  version: '0.1.0',
  schemaVersion: 7,
  databasePath: '/home/user/.local/share/dev.linote.app/linote.db',
  backend: 'rust',
  closeRetentionMs: 5000,
};

describe('AboutDialog', () => {
  it('shows the installed version and where the data lives', async () => {
    render(<AboutDialog onClose={vi.fn()} desktopAvailable loadInfo={async () => INFO} />);

    expect(await screen.findByText('0.1.0')).toBeInTheDocument();
    expect(screen.getByText('/home/user/.local/share/dev.linote.app')).toBeInTheDocument();
    expect(screen.getByText(/schema 7/)).toBeInTheDocument();
    expect(screen.getByText(/GNU General Public License v3\.0 or later/)).toBeInTheDocument();
  });

  it('reports a failed read without showing blank details', async () => {
    render(
      <AboutDialog
        onClose={vi.fn()}
        desktopAvailable
        loadInfo={() => Promise.reject(new Error('The database could not be opened.'))}
      />,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent('The database could not be opened.');
    expect(screen.queryByText('Version')).not.toBeInTheDocument();
  });

  it('explains that details need the desktop application in the browser preview', () => {
    render(<AboutDialog onClose={vi.fn()} desktopAvailable={false} />);
    expect(screen.getByRole('alert')).toHaveTextContent(/desktop application/);
  });

  it('closes with Escape and the Close button', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(<AboutDialog onClose={onClose} desktopAvailable loadInfo={async () => INFO} />);

    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
