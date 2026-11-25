import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { describe, expect, it } from 'vitest';
import { useFileDialogs } from './FileDialogs';
import type { FileDialogController } from './FileDialogs';

function Harness({ onReady }: { readonly onReady: (controller: FileDialogController) => void }) {
  const controller = useFileDialogs();
  useEffect(() => {
    onReady(controller);
  }, [controller, onReady]);
  return <>{controller.element}</>;
}

function setup(): () => FileDialogController {
  let current: FileDialogController | null = null;
  render(
    <Harness
      onReady={(controller) => {
        current = controller;
      }}
    />,
  );
  return () => {
    if (!current) throw new Error('Dialogs were not mounted');
    return current;
  };
}

describe('file dialogs', () => {
  it('explains formatting loss and lets the user continue or cancel', async () => {
    const user = userEvent.setup();
    const controller = setup();

    let proceed: Promise<boolean> = Promise.resolve(false);
    act(() => {
      proceed = controller().interactions.confirmFormattingLoss('txt', {
        hasLoss: true,
        features: ['Bold', 'Highlight'],
      });
    });

    const dialog = await screen.findByRole('dialog', { name: 'Formatting will not be saved' });
    expect(dialog).toHaveTextContent('plain text (.txt)');
    expect(dialog).toHaveTextContent('Bold will not be included');
    expect(dialog).toHaveTextContent('Highlight will not be included');

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(proceed).resolves.toBe(false);

    act(() => {
      proceed = controller().interactions.confirmFormattingLoss('md', {
        hasLoss: true,
        features: ['Underline'],
      });
    });
    await user.click(await screen.findByRole('button', { name: 'Save anyway' }));
    await expect(proceed).resolves.toBe(true);
  });

  it('offers reload, overwrite, and cancel for an external conflict', async () => {
    const user = userEvent.setup();
    const controller = setup();

    let choice = controller().interactions.chooseConflict('/tmp/note.md', null);
    const dialog = await screen.findByRole('dialog', { name: 'The file changed outside LiNote' });
    expect(dialog).toHaveTextContent('note.md');
    await user.click(screen.getByRole('button', { name: 'Overwrite file' }));
    await expect(choice).resolves.toBe('overwrite');

    act(() => {
      choice = controller().interactions.chooseConflict('/tmp/note.md', null);
    });
    await user.click(await screen.findByRole('button', { name: 'Reload file' }));
    await expect(choice).resolves.toBe('reload');

    act(() => {
      choice = controller().interactions.chooseConflict('/tmp/note.md', null);
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expect(choice).resolves.toBe('cancel');
  });

  it('asks whether to save, discard, or keep a dirty file tab open', async () => {
    const user = userEvent.setup();
    const controller = setup();

    let close = controller().interactions.chooseCloseUnsaved('/tmp/dirty.md');
    expect(
      await screen.findByRole('dialog', { name: 'Save changes before closing?' }),
    ).toHaveTextContent('dirty.md');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await expect(close).resolves.toBe('save');

    act(() => {
      close = controller().interactions.chooseCloseUnsaved('/tmp/dirty.md');
    });
    await user.click(await screen.findByRole('button', { name: 'Discard changes' }));
    await expect(close).resolves.toBe('discard');

    act(() => {
      close = controller().interactions.chooseCloseUnsaved('/tmp/dirty.md');
    });
    await user.click(await screen.findByRole('button', { name: 'Cancel' }));
    await expect(close).resolves.toBe('cancel');
  });

  it('confirms replacement and reload explicitly', async () => {
    const user = userEvent.setup();
    const controller = setup();

    let overwrite = controller().interactions.confirmOverwrite('/tmp/existing.md');
    expect(await screen.findByRole('dialog', { name: 'Replace existing file?' })).toHaveTextContent(
      'existing.md',
    );
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await expect(overwrite).resolves.toBe(false);

    act(() => {
      overwrite = controller().interactions.confirmOverwrite('/tmp/existing.md');
    });
    await user.click(await screen.findByRole('button', { name: 'Replace file' }));
    await expect(overwrite).resolves.toBe(true);

    const reload = controller().interactions.confirmReload('/tmp/existing.md');
    expect(
      await screen.findByRole('dialog', { name: 'Reload the file from disk?' }),
    ).toHaveTextContent('discarded');
    await user.click(screen.getByRole('button', { name: 'Reload' }));
    await expect(reload).resolves.toBe(true);
  });
});
