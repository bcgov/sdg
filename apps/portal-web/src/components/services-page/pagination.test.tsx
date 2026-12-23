import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { ServicesPagination } from './pagination';

const capturedPress = vi.hoisted((): { previous?: () => void; next?: () => void } => ({}));

vi.mock(import('@repo/design-system/components/button'), async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    Button: (props) => {
      const { onPress } = props;
      if (props['aria-label'] === 'Previous page' && onPress) {
        capturedPress.previous = () =>
          onPress({
            type: 'press',
            pointerType: 'mouse',
            target: document.body,
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            x: 0,
            y: 0,
            continuePropagation: () => undefined,
          });
      }
      if (props['aria-label'] === 'Next page' && onPress) {
        capturedPress.next = () =>
          onPress({
            type: 'press',
            pointerType: 'mouse',
            target: document.body,
            shiftKey: false,
            ctrlKey: false,
            metaKey: false,
            altKey: false,
            x: 0,
            y: 0,
            continuePropagation: () => undefined,
          });
      }
      return <actual.Button {...props} />;
    },
  };
});

describe('ServicesPagination', () => {
  it('does not call onPageChange when clicking the already-active page button', async () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<ServicesPagination pageCount={3} currentPage={1} onPageChange={onPageChange} summary="29 results" />);
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    expect(onPageChange).not.toHaveBeenCalled();
  });

  it('handles ServicesPagination clicks safely when onPageChange is omitted', async () => {
    render(<ServicesPagination pageCount={3} currentPage={2} summary="Showing results 13 - 24 of 29 services" />);
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Page 1' }));
    expect(screen.getByRole('button', { name: 'Page 2' })).toHaveAttribute('aria-current', 'page');
  });

  it('guards goToPrevious and goToNext when already at page bounds', () => {
    const onPageChange = vi.fn<(page: number) => void>();
    render(<ServicesPagination pageCount={1} currentPage={1} onPageChange={onPageChange} summary="1 result" />);

    capturedPress.previous?.();
    capturedPress.next?.();

    expect(onPageChange).not.toHaveBeenCalled();
  });
});
