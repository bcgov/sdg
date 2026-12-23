/**
 * A `mailto:` link for an address, or a `tel:` link for a number: its digits and a leading +, without an extension,
 * whose digits would otherwise be dialled as part of the number.
 */
export function contactHref(type: 'email' | 'phone', value: string): string {
  if (type === 'email') return `mailto:${value}`;
  const [number = ''] = value.split(/ext|x|#/i, 1);
  return `tel:${number.replaceAll(/[^\d+]/g, '')}`;
}
