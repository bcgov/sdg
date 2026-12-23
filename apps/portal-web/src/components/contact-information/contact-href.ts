/**
 * A `mailto:` link for an address, or a `tel:` link for a number: its digits and a leading +, without an extension,
 * whose digits would otherwise be dialled as part of the number.
 */
export function contactHref(type: 'email' | 'phone', value: string): string {
  if (type === 'email') return `mailto:${value}`;
  return `tel:${value.replace(/\s*(?:ext|x|#).*$/i, '').replace(/[^\d+]/g, '')}`;
}
