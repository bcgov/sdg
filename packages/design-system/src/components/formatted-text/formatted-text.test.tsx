import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { FormattedText } from './formatted-text';

afterEach(cleanup);

// fileURLToPath on the string: jsdom replaces the global URL class.
const stylesheet = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'formatted-text.module.css'), 'utf8');

/** The rendered blocks in order: a paragraph's text, or a list's items. */
function blocksOf(text: string) {
  const { container } = render(<FormattedText text={text} />);
  return [...(container.firstElementChild?.children ?? [])].map((block) =>
    block.tagName === 'UL' ? [...block.children].map((item) => item.textContent) : block.textContent,
  );
}

describe('FormattedText', () => {
  it('renders two paragraphs and a three-item list as p, p and ul', () => {
    const { container } = render(
      <FormattedText text={'Apply online.\n\nYou will need:\n\n- your birth certificate\n- photo ID\n- a pen'} />,
    );
    expect([...container.firstElementChild!.children].map((block) => block.tagName)).toEqual(['P', 'P', 'UL']);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'your birth certificate',
      'photo ID',
      'a pen',
    ]);
  });

  it('shows markup as typed, never as elements', () => {
    const typed = 'Use <b>bold</b> <script>alert(1)</script> &amp; **stars**';
    const { container } = render(<FormattedText text={`${typed}\n\n- ${typed}`} />);
    expect(container.querySelector('p')?.textContent).toBe(typed);
    expect(container.querySelector('li')?.textContent).toBe(typed);
    expect(container.querySelector('b, script, strong')).toBeNull();
  });

  it('starts and ends a list without needing a blank line', () => {
    expect(blocksOf('Bring:\n- photo ID\n- a pen\nThen wait.')).toEqual([
      'Bring:',
      ['photo ID', 'a pen'],
      'Then wait.',
    ]);
  });

  it('starts a list only at a line beginning with a hyphen and a space', () => {
    expect(blocksOf('-5 degrees\nMonday - Friday')).toEqual(['-5 degrees\nMonday - Friday']);
  });

  it('keeps a single newline as a line break inside its paragraph', () => {
    expect(blocksOf('1 Main St\nVictoria BC')).toEqual(['1 Main St\nVictoria BC']);
    expect(stylesheet).toMatch(/\.paragraph \{[^}]*white-space: pre-line;/u);
  });

  it('reads Windows line endings, and any run of blank lines as one break', () => {
    expect(blocksOf('\r\nOne\r\n \r\n\r\nTwo\r\n- a\r\n- b\r\n')).toEqual(['One', 'Two', ['a', 'b']]);
  });

  it.each(['', ' \n\n '])('renders nothing for blank text %j', (text) => {
    expect(render(<FormattedText text={text} />).container.childElementCount).toBe(0);
  });

  it('merges className onto its root', () => {
    const { container } = render(<FormattedText text="One" className="extra" />);
    expect(container.firstElementChild?.className).toMatch(/formatted.*\bextra\b/i);
  });
});
