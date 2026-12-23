import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AnatomyTable, type AnatomyRow } from '.';

afterEach(cleanup);

const rows: readonly AnatomyRow[] = [
  { id: 'title', region: 'Title', prop: <code>title</code>, figma: 'Title text' },
  { id: 'body', region: 'Body', prop: <code>children</code> },
];

describe('AnatomyTable', () => {
  it('lists each region with its prop and Figma name, and marks the ones not compared yet', () => {
    render(<AnatomyTable component="Card" caption="Card regions" rows={rows} />);

    const table = screen.getByRole('table', { name: 'Card regions' });
    const [, title, body] = within(table).getAllByRole('row');
    expect(title).toHaveTextContent('TitletitleTitle text');
    expect(within(body!).getByRole('rowheader', { name: 'Body' })).toBeInTheDocument();
    expect(body).toHaveTextContent('Not compared yet');
    expect(screen.getByText('Work in progress')).toBeInTheDocument();
    expect(screen.getByText(/once Card is compared with the designers' Figma page/u)).toBeInTheDocument();
  });

  it('drops the work-in-progress alert once every row has its Figma name', () => {
    render(<AnatomyTable component="Card" caption="Card regions" rows={rows.slice(0, 1)} />);

    expect(screen.queryByText('Work in progress')).not.toBeInTheDocument();
  });
});
