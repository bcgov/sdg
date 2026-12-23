import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Link } from './link';

afterEach(cleanup);

const arrow = <svg data-testid="arrow" />;

describe('Link', () => {
  it('renders a plain link unchanged', () => {
    render(<Link href="/help">Help</Link>);
    expect(screen.getByRole('link', { name: 'Help' }).className).toBe('bcds-react-aria-Link medium false');
  });

  it('keeps the upstream button classes and adds the no-underline class', () => {
    render(
      <Link href="/services" isButton buttonVariant="secondary" size="small" className="extra">
        Services
      </Link>,
    );
    const { classList } = screen.getByRole('link', { name: 'Services' });
    expect(classList).toContain('bcds-react-aria-Button');
    expect(classList).toContain('small');
    expect(classList).toContain('secondary');
    expect(classList).toContain('extra');
    expect(classList.value).toMatch(/button/);
    expect(classList).not.toContain('danger');
    expect(classList).not.toContain('false');
  });

  it('defaults a button link to medium primary, like upstream', () => {
    render(
      <Link href="/services" isButton>
        Services
      </Link>,
    );
    const { classList } = screen.getByRole('link', { name: 'Services' });
    expect(classList).toContain('medium');
    expect(classList).toContain('primary');
  });

  it('keeps the danger class on a button link', () => {
    render(
      <Link href="/delete" isButton danger>
        Delete
      </Link>,
    );
    expect(screen.getByRole('link', { name: 'Delete' }).classList).toContain('danger');
  });

  it('keeps the upstream link classes and adds the icon-alignment class to a link with an icon', () => {
    render(
      <Link href="/services" size="small" iconRight={arrow} className="extra">
        Services
      </Link>,
    );
    const link = screen.getByRole('link', { name: 'Services' });
    const { classList } = link;
    expect(classList).toContain('bcds-react-aria-Link');
    expect(classList).toContain('small');
    expect(classList).toContain('extra');
    expect(classList.value).toMatch(/withIcon/);
    expect(classList).not.toContain('false');
    // The alignment rule targets upstream's icon wrapper by its class name.
    expect(screen.getByTestId('arrow').parentElement?.className).toBe('bcds-react-aria-Link--Icon');
  });

  it('keeps the danger class on a link with an icon', () => {
    render(
      <Link href="/delete" danger iconLeft={arrow}>
        Delete
      </Link>,
    );
    expect(screen.getByRole('link', { name: 'Delete' }).classList).toContain('danger');
  });

  it('leaves a link-button with an icon to the button styles', () => {
    render(
      <Link href="/services" isButton iconRight={arrow}>
        Services
      </Link>,
    );
    expect(screen.getByRole('link', { name: 'Services' }).className).not.toMatch(/withIcon/);
  });

  it('leaves an unstyled link alone', () => {
    render(
      <Link href="/help" isButton isUnstyled>
        Help
      </Link>,
    );
    expect(screen.getByRole('link', { name: 'Help' }).className).not.toMatch(/bcds|button/);
  });
});
