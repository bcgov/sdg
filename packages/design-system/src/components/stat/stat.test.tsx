import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Stat } from './stat';

afterEach(cleanup);

describe('Stat', () => {
  it('renders the title as the term for its value, and not as a heading', () => {
    render(<Stat title="Active workspaces" value={0} />);
    expect(screen.getByRole('term').textContent).toBe('Active workspaces');
    expect(screen.getByRole('definition').textContent).toBe('0');
    expect(screen.queryByRole('heading')).toBeNull();
  });

  it('passes other attributes to its root and keeps its own class', () => {
    render(<Stat title="Members" value="12" id="members" className="own" />);
    const root = screen.getByRole('term').parentElement;
    expect(root?.id).toBe('members');
    expect(root?.classList.contains('own')).toBe(true);
    expect(root?.classList.length).toBe(2);
  });
});
