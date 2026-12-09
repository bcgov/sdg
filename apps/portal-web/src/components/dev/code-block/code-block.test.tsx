import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CodeBlock } from '.';

afterEach(() => {
  vi.useRealTimers();
});

describe('CodeBlock', () => {
  it('shows the code', () => {
    render(<CodeBlock code="const a = 1;" />);

    expect(screen.getByText('const a = 1;')).toBeInTheDocument();
  });

  it('has no copy button without a label', () => {
    render(<CodeBlock code="const a = 1;" />);

    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('copies the code and says so when a label names it', async () => {
    // user-event stands in for the clipboard, which jsdom lacks.
    const user = userEvent.setup();
    render(<CodeBlock code="const a = 1;" label="Usage" />);

    await user.click(screen.getByRole('button', { name: 'Copy Usage code' }));

    expect(await navigator.clipboard.readText()).toBe('const a = 1;');
    expect(await screen.findByRole('button', { name: 'Usage code copied' })).toBeInTheDocument();
  });

  it('resets the copied state after 2 seconds', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const writeText = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    render(<CodeBlock code="const a = 1;" label="Usage" />);

    fireEvent.click(screen.getByRole('button', { name: 'Copy Usage code' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(writeText).toHaveBeenCalledWith('const a = 1;');
    expect(screen.getByRole('button', { name: 'Usage code copied' })).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByRole('button', { name: 'Copy Usage code' })).toBeInTheDocument();
  });
});
