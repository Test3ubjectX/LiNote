import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DefaultAppSettings } from './DefaultAppSettings';
import type { DefaultAppController } from './useDefaultApp';

function controller(overrides: Partial<DefaultAppController> = {}): DefaultAppController {
  return {
    status: { plainText: false, markdown: false, available: true, unavailableReason: null },
    busy: false,
    problem: null,
    error: null,
    available: true,
    makeDefault: vi.fn(),
    refresh: vi.fn(),
    ...overrides,
  };
}

describe('DefaultAppSettings', () => {
  it('shows each text type separately so a partial state is visible', () => {
    render(
      <DefaultAppSettings
        defaultApp={controller({
          status: { plainText: true, markdown: false, available: true, unavailableReason: null },
        })}
      />,
    );

    expect(screen.getByText('Plain text')).toBeInTheDocument();
    expect(screen.getByText('Markdown')).toBeInTheDocument();
    expect(screen.getAllByText('LiNote')).toHaveLength(1);
    expect(screen.getByText('Another app')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Make LiNote the default' })).toBeEnabled();
  });

  it('drops the button once both types open in LiNote', () => {
    render(
      <DefaultAppSettings
        defaultApp={controller({
          status: { plainText: true, markdown: true, available: true, unavailableReason: null },
        })}
      />,
    );

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByText('LiNote opens text and Markdown documents.')).toBeInTheDocument();
  });

  it('asks the backend only when the user clicks', async () => {
    const user = userEvent.setup();
    const makeDefault = vi.fn();
    render(<DefaultAppSettings defaultApp={controller({ makeDefault })} />);

    await user.click(screen.getByRole('button', { name: 'Make LiNote the default' }));
    expect(makeDefault).toHaveBeenCalledTimes(1);
  });

  it('disables the button while the change is running', () => {
    render(<DefaultAppSettings defaultApp={controller({ busy: true })} />);

    expect(screen.getByRole('button', { name: 'Setting the default…' })).toBeDisabled();
  });

  it('explains why the control is unavailable instead of offering it', () => {
    const reason =
      'LiNote is not installed as a desktop application, so a file manager cannot hand it documents.';
    render(
      <DefaultAppSettings
        defaultApp={controller({
          status: {
            plainText: false,
            markdown: false,
            available: false,
            unavailableReason: reason,
          },
        })}
      />,
    );

    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText('Another app')).not.toBeInTheDocument();
  });

  it('reports what still opens elsewhere after a partial change', () => {
    const problem = 'Plain text now opens in LiNote, but Markdown files still open elsewhere.';
    render(
      <DefaultAppSettings
        defaultApp={controller({
          status: { plainText: true, markdown: false, available: true, unavailableReason: null },
          problem,
        })}
      />,
    );

    expect(screen.getByText(problem)).toBeInTheDocument();
  });

  it('announces a failed command', () => {
    render(
      <DefaultAppSettings
        defaultApp={controller({ error: 'The default application could not be changed.' })}
      />,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The default application could not be changed.',
    );
  });
});
