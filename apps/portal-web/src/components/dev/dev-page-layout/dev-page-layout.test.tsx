import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { DevPageLayout } from '.';

// The pages menu and breadcrumbs need the router; they're tested with it in routes/dev/dev-pages.test.tsx.
vi.mock('../dev-pages-menu', () => ({ DevPagesMenu: () => null }));
vi.mock('../dev-breadcrumbs', () => ({ DevBreadcrumbs: () => null, useCurrentDevPageGroup: () => undefined }));

afterEach(cleanup);

describe('DevPageLayout', () => {
  it('links to the Figma page when there is one', () => {
    render(
      <DevPageLayout title="Card" figmaUrl="https://www.figma.com/design/abc/Cards">
        <p>Content</p>
      </DevPageLayout>,
    );

    expect(screen.getByRole('link', { name: 'Design reference in Figma' })).toHaveAttribute(
      'href',
      'https://www.figma.com/design/abc/Cards',
    );
  });

  it('has no Figma link without one', () => {
    render(
      <DevPageLayout title="Card">
        <p>Content</p>
      </DevPageLayout>,
    );

    expect(screen.queryByRole('link', { name: 'Design reference in Figma' })).not.toBeInTheDocument();
  });
});
