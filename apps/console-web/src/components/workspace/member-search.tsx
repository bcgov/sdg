import { Button } from '@repo/design-system/components/button';
import { Text } from '@repo/design-system/components/text';
import { TextField } from '@repo/design-system/components/text-field';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';

import { type MemberCandidate, type MemberCandidates, memberKeys, searchMemberCandidates } from '../../api/members';
import { MIN_QUERY_LENGTH, SEARCH_DEBOUNCE_MS } from '../feature-flags/people-search';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';

import styles from './workspace.module.css';

/** R20: only someone who has signed in to the console can be added. */
export const SIGN_IN_FIRST =
  'No one who has signed in to the console matches. A person must sign in to the console once before they can be added.';

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

function CandidateButton({
  person,
  onChoose,
}: Readonly<{ person: MemberCandidate; onChoose: (p: MemberCandidate) => void }>) {
  const choose = useCallback(() => onChoose(person), [person, onChoose]);
  return (
    <li>
      <Button variant="secondary" isDisabled={person.member} onPress={choose}>
        <span className={styles.person}>
          <strong>{person.displayName}</strong>
          <span className={styles.personDetail}>{person.email ?? 'No email'}</span>
          {person.member && <span className={styles.personDetail}>Member</span>}
        </span>
      </Button>
    </li>
  );
}

function Candidates({
  found,
  onChoose,
}: Readonly<{ found: MemberCandidates; onChoose: (p: MemberCandidate) => void }>) {
  if (found.results.length === 0) return <Text elementType="p">{SIGN_IN_FIRST}</Text>;
  return (
    <>
      <ul className={styles.results} aria-label="People found">
        {found.results.map((person) => (
          <CandidateButton key={person.principalId} person={person} onChoose={onChoose} />
        ))}
      </ul>
      {found.more && (
        <Text elementType="p">
          Showing the first {found.results.length} matches. Refine your search to find others.
        </Text>
      )}
    </>
  );
}

interface MemberSearchProps {
  readonly workspaceId: string;
  readonly onChoose: (person: MemberCandidate) => void;
}

/**
 * Finds people who have signed in to the console by name or email (R20, KTD18): existing members show as "Member" and
 * can't be picked. Waits 300 ms after typing and sends nothing shorter than 2 characters.
 */
export function MemberSearch({ workspaceId, onChoose }: MemberSearchProps) {
  const [text, setText] = useState('');
  const typed = text.trim();
  const query = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const isReady = query.length >= MIN_QUERY_LENGTH;
  const search = useQuery({
    queryKey: memberKeys.candidates(workspaceId, query),
    queryFn: () => searchMemberCandidates(workspaceId, query),
    enabled: isReady,
  });
  const { data, error, isError, isFetching, refetch } = search;
  const retry = useCallback(() => void refetch(), [refetch]);
  const isCurrent = typed === query && isReady && !isFetching;
  const notice = isError && isCurrent ? loadFailureNotice(error, 'The search', retry) : null;
  return (
    <div className={styles.search}>
      <TextField
        label="Find a person"
        description="Part of their name or email"
        type="search"
        value={text}
        onChange={setText}
      />
      {typed.length < MIN_QUERY_LENGTH && (
        <Text elementType="p">Enter at least {MIN_QUERY_LENGTH} characters to search.</Text>
      )}
      {typed.length >= MIN_QUERY_LENGTH && !isCurrent && <Text elementType="p">Searching…</Text>}
      {notice && <NoticeAlert notice={notice} />}
      {isCurrent && data && !isError && <Candidates found={data} onChoose={onChoose} />}
    </div>
  );
}
