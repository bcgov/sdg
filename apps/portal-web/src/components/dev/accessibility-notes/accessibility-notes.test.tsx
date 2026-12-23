import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { AccessibilityNotes } from '.';

afterEach(cleanup);

const done = <li>Named by its title.</li>;
const whenYouUse = (
  <>
    <li>Pick a heading level.</li>
    <li>Keep titles distinct.</li>
  </>
);

describe('AccessibilityNotes', () => {
  it('lists what is done for you and what to do when you use it', () => {
    render(<AccessibilityNotes done={done} whenYouUse={whenYouUse} />);

    const section = screen.getByRole('region', { name: 'Accessibility notes' });
    const [doneList, whenYouUseList] = within(section).getAllByRole('list');
    expect(within(section).getByRole('heading', { level: 3, name: 'Done for you' })).toBeInTheDocument();
    expect(within(section).getByRole('heading', { level: 3, name: 'When you use it' })).toBeInTheDocument();
    expect(
      within(doneList!)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['Named by its title.']);
    expect(within(whenYouUseList!).getAllByRole('listitem')).toHaveLength(2);
  });

  it('leaves out "When you use it" when there is nothing to do', () => {
    render(<AccessibilityNotes done={done} />);

    expect(screen.queryByRole('heading', { name: 'When you use it' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('list')).toHaveLength(1);
  });

  it('shows its children before the lists', () => {
    render(
      <AccessibilityNotes done={done}>
        <p>An example.</p>
      </AccessibilityNotes>,
    );

    const section = screen.getByRole('region', { name: 'Accessibility notes' });
    expect(section.querySelector('p')).toHaveTextContent('An example.');
    expect(within(section).getAllByRole('heading')[1]).toHaveTextContent('Done for you');
  });

  it('adds a keyboard table, with each key of a chord marked up', () => {
    const keyboard = [
      ['Tab', 'Moves to the next link.'],
      ['Shift+Tab', 'Moves back.'],
    ] as const;
    render(<AccessibilityNotes done={done} keyboard={keyboard} />);

    const table = screen.getByRole('table', { name: 'Keyboard' });
    expect(
      within(table)
        .getAllByRole('rowheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Tab', 'Shift + Tab']);
    expect(within(table).getByRole('row', { name: /Shift/ })).toHaveTextContent('Moves back.');
  });
});
