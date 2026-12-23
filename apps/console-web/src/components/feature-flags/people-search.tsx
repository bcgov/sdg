import { Button } from '@repo/design-system/components/button';
import { Text } from '@repo/design-system/components/text';
import { TextField } from '@repo/design-system/components/text-field';
import { useCallback } from 'react';

import type { Audience, Person, PeopleSearchResult } from '../../api/feature-flags';
import { NoticeAlert } from '../service-clients/notice';
import { dateTime, KIND_LABELS, people } from './labels';
import { MIN_QUERY_LENGTH, usePeopleFinder } from './use-people-finder';

import styles from './feature-flags.module.css';

function PersonButton({ person, onChoose }: Readonly<{ person: Person; onChoose: (person: Person) => void }>) {
  const choose = useCallback(() => onChoose(person), [person, onChoose]);
  return (
    <li>
      <Button variant="secondary" onPress={choose}>
        <span className={styles.person}>
          <strong>{person.displayName}</strong>
          <span className={styles.personDetail}>{person.email ?? 'No email'}</span>
          <span className={styles.personDetail}>
            {KIND_LABELS[person.kind]}, last signed in{' '}
            <time dateTime={person.lastSignInAt}>{dateTime.format(new Date(person.lastSignInAt))}</time>
          </span>
        </span>
      </Button>
    </li>
  );
}

function Results({ result, onChoose }: Readonly<{ result: PeopleSearchResult; onChoose: (p: Person) => void }>) {
  if (result.results.length === 0) return <Text elementType="p">No one matches that search.</Text>;
  return (
    <>
      <ul className={styles.results} aria-label="People found">
        {result.results.map((person) => (
          <PersonButton key={person.principalId} person={person} onChoose={onChoose} />
        ))}
      </ul>
      {result.more && (
        <Text elementType="p">
          Showing the first {result.results.length} matches. Refine your search to find someone else.
        </Text>
      )}
    </>
  );
}

/** What the polite live region (an `output`, role status) says: how many people were found, once a search has answered. */
function announcement(result: PeopleSearchResult | undefined): string {
  if (!result) return '';
  if (result.results.length === 0) return 'No people found.';
  return `${people(result.results.length)} found${result.more ? ', and more match' : ''}.`;
}

interface PeopleSearchProps {
  audience: Audience;
  onChoose: (person: Person) => void;
}

/**
 * Finds people by partial name or email among those who sign in to the flag's apps (R18, KTD9): a text field and a
 * list of results, each a button (the design system has no combobox). Waits 300 ms after typing and sends nothing
 * shorter than 2 characters.
 */
export function PeopleSearch({ audience, onChoose }: Readonly<PeopleSearchProps>) {
  const { text, setText, isTooShort, isSearching, result, notice } = usePeopleFinder(audience);
  return (
    <div className={styles.search}>
      <TextField
        label="Find a person"
        description="Part of their name or email"
        type="search"
        value={text}
        onChange={setText}
      />
      {isTooShort && <Text elementType="p">Enter at least {MIN_QUERY_LENGTH} characters to search.</Text>}
      {isSearching && <Text elementType="p">Searching…</Text>}
      {notice && <NoticeAlert notice={notice} />}
      {result && <Results result={result} onChoose={onChoose} />}
      <output className={styles.visuallyHidden} aria-label="Search results">
        {announcement(result)}
      </output>
    </div>
  );
}
