import { faPhone } from '@fortawesome/free-solid-svg-icons';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Badge } from '../badge';
import { Link } from '../link';
import { Card } from './card';

afterEach(cleanup);

// Card supplies the link text (the title) when it clones the link element.
function PermitLink({ children, ...props }: ComponentProps<'a'>) {
  return (
    <a href="/permits/new" {...props}>
      {children}
    </a>
  );
}

const saveButton = <button type="button">Save</button>;
const badge = <Badge icon={faPhone} />;
const titledBadge = <Badge icon={faPhone} title="Phone" />;
const permitLink = <PermitLink className="own" />;
const servicesCardLink = <Link href="https://www2.gov.bc.ca/gov/content/governments/government-id/bc-services-card" />;

describe('Card', () => {
  it('renders an article named by its title, a paragraph by default', () => {
    render(<Card title="Apply for a permit" />);
    const card = screen.getByRole('article', { name: 'Apply for a permit' });
    expect(card).toBeDefined();
    expect(screen.getByText('Apply for a permit').tagName).toBe('P');
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('uses titleElement for a heading, still naming the article', () => {
    render(<Card title="Permits" titleElement="h3" />);
    expect(screen.getByRole('heading', { level: 3, name: 'Permits' })).toBeDefined();
    expect(screen.getByRole('article', { name: 'Permits' })).toBeDefined();
  });

  it('sizes the title by titleSize alone, whatever its element', () => {
    const { rerender } = render(<Card title="Permits" />);
    expect(screen.getByText('Permits').className).toMatch(/medium/);
    rerender(<Card title="Permits" titleSize="large" />);
    expect(screen.getByText('Permits').className).toMatch(/large/);
    expect(screen.getByText('Permits').className).not.toMatch(/medium/);
    rerender(<Card title="Permits" titleElement="h2" />);
    expect(screen.getByText('Permits').tagName).toBe('H2');
    expect(screen.getByText('Permits').className).toMatch(/medium/);
  });

  it('renders description, body and buttons only when given', () => {
    const { rerender } = render(<Card title="Permits" />);
    const card = screen.getByRole('article');
    // Only the title, which is a paragraph by default.
    expect(card.querySelectorAll('p')).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();

    rerender(
      <Card title="Permits" description="Short summary." buttons={saveButton}>
        <span>Body text</span>
      </Card>,
    );
    expect(screen.getByText('Short summary.').tagName).toBe('P');
    expect(screen.getByText('Body text')).toBeDefined();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined();
  });

  it('leaves the badge to set its own accessibility: hidden by default', () => {
    render(<Card title="Permits" badge={badge} />);
    const card = screen.getByRole('article');
    expect(card.querySelector('svg[data-icon="phone"]')).not.toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('leaves the badge to set its own accessibility: named when it has a title', () => {
    render(<Card title="Permits" badge={titledBadge} />);
    expect(screen.getByRole('img', { name: 'Phone' })).toBeDefined();
  });

  it('wraps the title in the link element and keeps buttons separate', () => {
    render(<Card title="Apply for a permit" linkElement={permitLink} buttons={saveButton} />);
    const link = screen.getByRole('link', { name: 'Apply for a permit' });
    expect(link.getAttribute('href')).toBe('/permits/new');
    expect(link.classList).toContain('own');
    expect(link.className).toMatch(/titleLink/);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDefined();
  });

  it('ends a linked title with a hidden chevron, kept on a line with the last word', () => {
    render(<Card title="Apply for a permit" linkElement={permitLink} />);
    const link = screen.getByRole('link', { name: 'Apply for a permit' });
    const chevron = link.querySelector('svg');
    expect(chevron?.getAttribute('aria-hidden')).toBe('true');
    expect(chevron?.parentElement?.textContent).toBe('permit');
    expect(chevron?.parentElement?.className).toMatch(/noWrap/);
  });

  it('keeps a one-word linked title with its chevron', () => {
    render(<Card title="Permits" linkElement={permitLink} />);
    const chevron = screen.getByRole('link', { name: 'Permits' }).querySelector('svg');
    expect(chevron?.parentElement?.textContent).toBe('Permits');
  });

  it('has no chevron without a link', () => {
    render(<Card title="Permits" />);
    expect(screen.getByRole('article').querySelector('svg')).toBeNull();
  });

  it('takes an external link element', () => {
    render(<Card title="BC Services Card" linkElement={servicesCardLink} />);
    const link = screen.getByRole('link', { name: 'BC Services Card' });
    expect(link.getAttribute('href')).toMatch(/^https:\/\/www2\.gov\.bc\.ca\//);
    expect(link.className).toMatch(/titleLink/);
  });

  it('has no link without a link element', () => {
    render(<Card title="Permits" />);
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('passes className and other props to the root', () => {
    render(<Card title="Permits" className="extra" data-testid="card" />);
    const card = screen.getByRole('article');
    expect(card.classList).toContain('extra');
    expect(card.className).toMatch(/card/);
    expect(card.getAttribute('data-testid')).toBe('card');
  });

  it('adds the borderless class only when borderless is set', () => {
    const { rerender } = render(<Card title="Permits" />);
    const card = screen.getByRole('article');
    expect(card.className).not.toMatch(/borderless/);
    rerender(<Card title="Permits" borderless />);
    expect(card.className).toMatch(/borderless/);
  });

  it('applies the layout class from orientation and centered, with horizontal winning', () => {
    const { rerender } = render(<Card title="Permits" />);
    const card = screen.getByRole('article');
    expect(card.className).not.toMatch(/horizontal|centered/);
    rerender(<Card title="Permits" centered />);
    expect(card.className).toMatch(/centered/);
    rerender(<Card title="Permits" orientation="horizontal" />);
    expect(card.className).toMatch(/horizontal/);
    // @ts-expect-error -- centered can't be combined with horizontal.
    rerender(<Card title="Permits" orientation="horizontal" centered />);
    expect(card.className).toMatch(/horizontal/);
    expect(card.className).not.toMatch(/centered/);
  });

  it('adds the highlighted class only when highlighted is set', () => {
    const { rerender } = render(<Card title="Permits" />);
    const card = screen.getByRole('article');
    expect(card.className).not.toMatch(/highlighted/);
    rerender(<Card title="Permits" highlighted />);
    expect(card.className).toMatch(/highlighted/);
  });

  it('renders the image between the title and the description, on vertical cards only', () => {
    const { rerender } = render(
      <Card title="Permits" description="Short summary." imageSrc="/permit.png" imageAlt="A permit form" />,
    );
    const img = screen.getByRole('img', { name: 'A permit form' });
    expect(img.getAttribute('src')).toBe('/permit.png');
    const title = screen.getByText('Permits');
    const description = screen.getByText('Short summary.');
    expect(title.compareDocumentPosition(img) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(img.compareDocumentPosition(description) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // @ts-expect-error -- an image can't be combined with horizontal.
    rerender(<Card title="Permits" orientation="horizontal" imageSrc="/permit.png" />);
    expect(screen.getByRole('article').querySelector('img')).toBeNull();
  });

  it('leaves the image decorative by default: empty alt text, so screen readers skip it', () => {
    render(<Card title="Permits" imageSrc="/permit.png" />);
    const img = screen.getByRole('article').querySelector('img');
    expect(img?.getAttribute('alt')).toBe('');
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('clamps the description only when clampDescription is set, keeping all its text', () => {
    const text = 'A long description that would run over three lines in a narrow card.';
    const { rerender } = render(<Card title="Permits" description={text} />);
    expect(screen.getByText(text).className).not.toMatch(/clamped/);
    rerender(<Card title="Permits" description={text} clampDescription />);
    expect(screen.getByText(text).className).toMatch(/clamped/);
  });

  it('has no info button when the clamped text fits', () => {
    render(<Card title="Permits" description="Short." clampDescription />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens the full description from an info button when the text is cut off', async () => {
    const user = userEvent.setup();
    const text = 'A long description that runs over three lines.';
    // jsdom doesn't lay text out, so make the description taller than its box.
    const scrollHeight = vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(100);
    const clientHeight = vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(72);
    try {
      render(<Card title="Permits" description={text} clampDescription />);
      const button = screen.getByRole('button', { name: 'Full description of Permits' });
      await user.click(button);
      const dialog = await screen.findByRole('dialog', { name: 'Permits' });
      expect(dialog.textContent).toContain(text);
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog')).toBeNull();
    } finally {
      scrollHeight.mockRestore();
      clientHeight.mockRestore();
    }
  });
});
