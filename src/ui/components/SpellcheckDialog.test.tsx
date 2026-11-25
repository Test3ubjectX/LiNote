import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { SpellcheckDialog } from './SpellcheckDialog';

describe('SpellcheckDialog', () => {
  it('toggles spell checking and changes language', async () => {
    const user = userEvent.setup();
    const onToggle = vi.fn();
    const onLanguageChange = vi.fn();
    render(
      <SpellcheckDialog
        enabled
        language="en_US"
        languages={['en_US', 'en_GB']}
        available
        guidance={null}
        onToggle={onToggle}
        onLanguageChange={onLanguageChange}
        onClose={vi.fn()}
      />,
    );

    const checkbox = screen.getByRole('checkbox', { name: 'Enable spell checking' });
    expect(checkbox).toBeChecked();
    await user.click(checkbox);
    expect(onToggle).toHaveBeenCalledWith(false);
    await user.selectOptions(screen.getByRole('combobox', { name: 'Language' }), 'en_GB');
    expect(onLanguageChange).toHaveBeenCalledWith('en_GB');
  });

  it('shows installation guidance when no dictionary is available', () => {
    render(
      <SpellcheckDialog
        enabled={false}
        language=""
        languages={[]}
        available={false}
        guidance="Install hunspell-en."
        onToggle={vi.fn()}
        onLanguageChange={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('Install hunspell-en.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(screen.getByText(/sudo dnf install hunspell-en/)).toBeInTheDocument();
  });
});
