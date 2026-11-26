import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./app/App', () => ({ App: () => <div>shell</div> }));
vi.mock('./lib/revealWindow', () => ({ revealWindow: vi.fn().mockResolvedValue(undefined) }));

import { revealWindow } from './lib/revealWindow';
import { Root } from './Root';

describe('Root', () => {
  it('reveals the hidden window once the shell has mounted', async () => {
    render(<Root />);

    expect(await screen.findByText('shell')).toBeInTheDocument();
    expect(revealWindow).toHaveBeenCalledTimes(1);
  });
});
