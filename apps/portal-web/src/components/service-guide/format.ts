const UNITS = {
  D: 'day',
  M: 'month',
  Y: 'year',
  TH: 'hour',
  TM: 'minute',
} as const;

function isUnit(key: string): key is keyof typeof UNITS {
  return key in UNITS;
}

const inWords = (value: number, unit: string) =>
  new Intl.NumberFormat('en-CA', { style: 'unit', unit, unitDisplay: 'long' }).format(value);

const DOLLARS = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });

/** An ISO 8601 duration of one unit in words, e.g. "10 days"; whole weeks, stored as days, as weeks. */
export function formatDuration(duration: string | null): string | undefined {
  const match = /^P(T?)(\d+)([DHMY])$/.exec(duration ?? '');
  if (!match) return undefined;
  const [, time = '', digits = '', letter = ''] = match;
  const value = Number(digits);
  const key = `${time}${letter}`;
  if (!isUnit(key)) return undefined;
  return key === 'D' && value % 7 === 0 ? inWords(value / 7, 'week') : inWords(value, UNITS[key]);
}

/** An amount in Canadian dollars, e.g. "$1,250.50". */
export const formatCost = (value: number): string => DOLLARS.format(value);
