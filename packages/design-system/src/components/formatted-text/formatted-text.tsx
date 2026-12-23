import type { JSX } from 'react';

import styles from './formatted-text.module.css';

export interface FormattedTextProps {
  /**
   * Plain text. A blank line starts a new paragraph, consecutive lines beginning with `- ` are a bulleted list, and
   * any other single newline is a line break. Everything else, markup included, shows as typed.
   */
  text: string;
  className?: string;
}

interface Line {
  /** Its line number in the text: the same words can appear twice. */
  readonly id: number;
  readonly content: string;
}

interface Block {
  readonly id: number;
  readonly kind: 'paragraph' | 'list';
  readonly lines: Line[];
}

const ITEM_MARKER = '- ';

function blocksOf(text: string): Block[] {
  const blocks: Block[] = [];
  let open: Block | undefined;
  for (const [id, line] of text.split(/\r\n|\r|\n/).entries()) {
    if (line.trim() === '') {
      open = undefined;
      continue;
    }
    const kind = line.startsWith(ITEM_MARKER) ? 'list' : 'paragraph';
    if (open?.kind !== kind) {
      open = { id, kind, lines: [] };
      blocks.push(open);
    }
    open.lines.push({ id, content: kind === 'list' ? line.slice(ITEM_MARKER.length) : line });
  }
  return blocks;
}

function TextBlock({ kind, lines }: Readonly<Omit<Block, 'id'>>): JSX.Element {
  if (kind === 'paragraph') {
    return <p className={styles['paragraph']}>{lines.map(({ content }) => content).join('\n')}</p>;
  }
  return (
    <ul className={styles['list']}>
      {lines.map(({ id, content }) => (
        <li key={id}>{content}</li>
      ))}
    </ul>
  );
}

/** Longer plain text as paragraphs and bulleted lists. Renders nothing for blank text. */
export function FormattedText({ text, className }: Readonly<FormattedTextProps>): JSX.Element | null {
  const blocks = blocksOf(text);
  if (blocks.length === 0) return null;
  return (
    <div className={[styles['formattedText'], className].filter(Boolean).join(' ')}>
      {blocks.map(({ id, kind, lines }) => (
        <TextBlock key={id} kind={kind} lines={lines} />
      ))}
    </div>
  );
}
