import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { DoDont } from '.';

afterEach(cleanup);

const recommended = <li>Keep titles short.</li>;
const avoid = (
  <>
    <li>Nesting links.</li>
    <li>Colour alone.</li>
  </>
);

describe('DoDont', () => {
  it('lists what is recommended and what to avoid under their own headings', () => {
    render(<DoDont recommended={recommended} avoid={avoid} />);

    expect(screen.getByRole('heading', { level: 3, name: 'Recommended' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Avoid' })).toBeInTheDocument();
    const [doList, dontList] = screen.getAllByRole('list');
    expect(doList).toHaveTextContent('Keep titles short.');
    expect(dontList).toHaveTextContent('Nesting links.Colour alone.');
  });
});
