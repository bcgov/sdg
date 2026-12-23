/** The words that lead into a list, e.g. "You can use it to:", after an earlier sentence. */
const LEAD_IN = /(?<=[.!?])\s+\p{Lu}[^.!?]*:$/u;

/** A description's opening paragraph as one line, without the list it may lead into; a card has no room for lists. */
export function openingText(description: string): string {
  const lines = description.trim().split(/\r\n|\r|\n/);
  const end = lines.findIndex((line) => line.trim() === '' || line.startsWith('- '));
  const opening = (end === -1 ? lines : lines.slice(0, end)).join(' ').trim();
  return opening.replace(LEAD_IN, '');
}
