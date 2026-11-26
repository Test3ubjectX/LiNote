import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { PrototypePage } from './PrototypePage';
import { createSampleDocument, projectDocument } from '../editor/model/document';

describe('technical prototype route', () => {
  it('keeps the validation harness available and separate', () => {
    render(<PrototypePage />);

    expect(screen.getByTestId('prototype-page')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'LiNote document prototype' })).toBeInTheDocument();
    expect(screen.getByText(/browser preview/i)).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /back to the application shell/i }),
    ).toBeInTheDocument();
  });

  it('still reconciles plain-mode edits', async () => {
    const user = userEvent.setup();
    render(<PrototypePage />);

    await user.click(screen.getByRole('button', { name: 'Switch to plain mode' }));
    const editor = screen.getByTestId('plain-editor');
    expect(editor).toHaveValue(projectDocument(createSampleDocument()));

    fireEvent.change(editor, { target: { value: 'A rewritten plain note' } });
    await user.click(screen.getByRole('button', { name: 'Switch to rich mode' }));

    expect(screen.getByTestId('rich-preview')).toHaveTextContent('A rewritten plain note');
    expect(screen.getByTestId('mode-status')).toHaveTextContent(/reconciled/i);
  });

  it('disables database checks in a browser preview', () => {
    render(<PrototypePage />);
    expect(screen.getByRole('button', { name: 'Run CRUD check' })).toBeDisabled();
  });
});
