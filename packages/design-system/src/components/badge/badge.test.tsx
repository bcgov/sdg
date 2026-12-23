import { faPhone } from '@fortawesome/free-solid-svg-icons';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Badge } from './badge';

afterEach(cleanup);

const logo = <img src="/logo.svg" alt="" data-testid="logo" />;

describe('Badge', () => {
  it('is decorative and hidden by default', () => {
    const { container } = render(<Badge icon={faPhone} />);
    const icon = container.firstElementChild;
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('is an image named by its title when it has one', () => {
    render(<Badge icon={faPhone} title="Phone" />);
    const icon = screen.getByRole('img', { name: 'Phone' });
    expect(icon.getAttribute('aria-hidden')).toBeNull();
  });

  it('renders a Font Awesome icon as its glyph', () => {
    render(<Badge icon={faPhone} title="Phone" />);
    const svg = screen.getByRole('img', { name: 'Phone' }).querySelector('svg');
    expect(svg?.getAttribute('data-icon')).toBe('phone');
    expect(svg?.getAttribute('class')).toMatch(/glyph/);
  });

  it('renders an element such as a logo as is', () => {
    render(<Badge icon={logo} title="BC Services Card" />);
    const icon = screen.getByRole('img', { name: 'BC Services Card' });
    expect(screen.getByTestId('logo').parentElement).toBe(icon);
    expect(icon.querySelector('svg')).toBeNull();
  });

  it('defaults to medium secondary and applies size and variant classes', () => {
    const { rerender } = render(<Badge icon={faPhone} title="Phone" />);
    const icon = screen.getByRole('img', { name: 'Phone' });
    expect(icon.className).toMatch(/medium/);
    expect(icon.className).toMatch(/secondary/);
    rerender(<Badge icon={faPhone} title="Phone" size="xlarge" variant="lightBlue" />);
    expect(icon.className).toMatch(/xlarge/);
    expect(icon.className).toMatch(/lightBlue/);
    expect(icon.className).not.toMatch(/medium|secondary/);
  });

  it('adds className after its own classes', () => {
    render(<Badge icon={faPhone} title="Phone" className="extra" />);
    const icon = screen.getByRole('img', { name: 'Phone' });
    expect(icon.classList).toContain('extra');
    expect(icon.className).toMatch(/badge/);
  });
});
