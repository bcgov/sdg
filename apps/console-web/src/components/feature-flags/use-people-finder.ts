import { useCallback, useEffect, useState } from 'react';

import type { Audience, PeopleSearchResult } from '../../api/feature-flags';
import { apiErrorKind } from '../../api/http';
import type { Notice } from '../service-clients/notice';
import { usePeopleSearch } from './use-feature-flags';

export const SEARCH_DEBOUNCE_MS = 300;
export const MIN_QUERY_LENGTH = 2;

export function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

/**
 * A failed search: the edge's WAF answers a bare 403 (`blocked`) to some text, e.g. an apostrophe, so that gets its
 * own advice. A 401 or core-api's 403 has already left the page.
 */
export function searchFailure(error: unknown, retry: () => void): Notice | null {
  const kind = apiErrorKind(error);
  if (kind === 'session-ended' || kind === 'not-authorized') return null;
  if (kind === 'blocked') {
    return {
      variant: 'warning',
      title: 'The search was blocked',
      description: 'Some punctuation, such as an apostrophe, can be refused. Search for part of the name instead.',
    };
  }
  return {
    variant: 'danger',
    title: "The search couldn't be completed",
    description: 'Try again in a moment.',
    retry,
  };
}

export interface PeopleFinder {
  readonly text: string;
  readonly setText: (text: string) => void;
  /** Fewer characters than a search needs, so nothing is sent. */
  readonly isTooShort: boolean;
  readonly isSearching: boolean;
  /** The answer to exactly what is typed now; undefined while searching or after a failure. */
  readonly result: PeopleSearchResult | undefined;
  readonly notice: Notice | null;
}

/** A people search's state: waits 300 ms after typing and sends nothing shorter than 2 characters. */
export function usePeopleFinder(audience: Audience): PeopleFinder {
  const [text, setText] = useState('');
  const typed = text.trim();
  const query = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const isReady = query.length >= MIN_QUERY_LENGTH;
  const { data, error, isError, isFetching, refetch } = usePeopleSearch(query, audience, isReady);
  const retry = useCallback(() => void refetch(), [refetch]);
  const isCurrent = typed === query && isReady && !isFetching;
  const isTooShort = typed.length < MIN_QUERY_LENGTH;
  return {
    text,
    setText,
    isTooShort,
    isSearching: !isTooShort && !isCurrent,
    result: isCurrent && !isError ? data : undefined,
    notice: isError && isCurrent ? searchFailure(error, retry) : null,
  };
}
