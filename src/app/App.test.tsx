import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { createSampleDocument, projectDocument } from '../editor/model/document';

describe('application shell', () => {
  it('renders the Phase 0 validation harness', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'LiNote' })).toBeInTheDocument();
    expect(screen.getByTestId('app-shell')).toBeInTheDocument();
    expect(screen.getByText(/foundation and technical validation/i)).toBeInTheDocument();
    expect(screen.getByText(/browser preview/i)).toBeInTheDocument();
  });

  it('switches modes, applies plain edits, and undoes them', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole('button', { name: 'Switch to plain mode' }));
    const editor = screen.getByTestId('plain-editor');
    expect(editor).toHaveValue(projectDocument(createSampleDocument()));

    fireEvent.change(editor, { target: { value: 'A rewritten plain note' } });
    await user.click(screen.getByRole('button', { name: 'Switch to rich mode' }));

    expect(screen.getByTestId('rich-preview')).toHaveTextContent('A rewritten plain note');
    expect(screen.getByTestId('mode-status')).toHaveTextContent(/reconciled/i);

    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByTestId('rich-preview')).toHaveTextContent('LiNote document model');
  });

  it('disables database checks in a browser preview', () => {
    render(<App />);
    expect(screen.getByRole('button', { name: 'Run CRUD check' })).toBeDisabled();
  });
});
