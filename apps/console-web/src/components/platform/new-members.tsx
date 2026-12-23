import { Avatar } from '@repo/design-system/components/avatar';
import { Button } from '@repo/design-system/components/button';
import { Select } from '@repo/design-system/components/select';
import { TextField } from '@repo/design-system/components/text-field';
import { faMagnifyingGlass, faXmark, FontAwesomeIcon } from '@repo/design-system/icons';
import { type KeyboardEvent, type RefObject, useCallback, useId, useMemo, useRef, useState } from 'react';
import type { Key } from 'react-aria-components';

import type { PeopleSearchResult, Person } from '../../api/feature-flags';
import { WORKSPACE_ROLE_LABELS, WORKSPACE_ROLES } from '../../api/workspaces';
import { people } from '../feature-flags/labels';
import { type PeopleFinder, usePeopleFinder } from '../feature-flags/use-people-finder';
import { NoticeAlert } from '../service-clients/notice';
import type { NewMember } from './create-with-members';
import type { NewMembers } from './use-create-workspace';

import styles from './create-workspace.module.css';

const SEARCH_ICON = <FontAwesomeIcon icon={faMagnifyingGlass} />;
const ROLE_ITEMS = WORKSPACE_ROLES.map((role) => ({ id: role, label: WORKSPACE_ROLE_LABELS[role] }));

/** Untyped because react-aria types `placeholder` on `Input` only; bcgov's TextField still hands it to its input. */
const PLACEHOLDER_PROPS: object = { placeholder: 'Search by name or email' };

function PersonSummary({ person }: Readonly<{ person: Person }>) {
  return (
    <>
      <Avatar name={person.displayName} size="small" decorative className={styles.avatar} />
      <span className={styles.person}>
        <span className={styles.name}>{person.displayName}</span>
        <span className={styles.email}>{person.email ?? 'No email'}</span>
      </span>
    </>
  );
}

function ResultRow({ person, onAdd }: Readonly<{ person: Person; onAdd: (person: Person) => void }>) {
  const add = useCallback(() => onAdd(person), [person, onAdd]);
  return (
    <li>
      <Button variant="tertiary" onPress={add}>
        <PersonSummary person={person} />
        <span className={styles.add}>Add</span>
      </Button>
    </li>
  );
}

interface ResultsProps {
  found: readonly Person[];
  result: PeopleSearchResult;
  onAdd: (person: Person) => void;
}

function Results({ found, result, onAdd }: Readonly<ResultsProps>) {
  if (result.results.length === 0) return <p className={styles.hint}>No one matches that search.</p>;
  if (found.length === 0 && !result.more) {
    return <p className={styles.hint}>Everyone who matches is already added.</p>;
  }
  return (
    <>
      {found.length > 0 && (
        <ul className={styles.results} aria-label="People found">
          {found.map((person) => (
            <ResultRow key={person.principalId} person={person} onAdd={onAdd} />
          ))}
        </ul>
      )}
      {result.more && <p className={styles.hint}>More people match. Refine your search to find someone else.</p>}
    </>
  );
}

/** What the polite live region says once a search has answered. */
function announcement(found: readonly Person[], result: PeopleSearchResult): string {
  if (found.length === 0) return 'No people found.';
  return `${people(found.length)} found${result.more ? ', and more match' : ''}.`;
}

function MemberRow({ member, members, onRemove }: Readonly<MemberRowProps>) {
  const { person, role } = member;
  const { setRole } = members;
  const change = useCallback(
    (key: Key | null) => {
      const next = WORKSPACE_ROLES.find((known) => known === key);
      if (next) setRole(person.principalId, next);
    },
    [person.principalId, setRole],
  );
  const remove = useCallback(() => onRemove(person), [person, onRemove]);
  return (
    <li className={styles.member}>
      <PersonSummary person={person} />
      <div className={styles.controls}>
        <span className={styles.role}>
          <Select
            aria-label={`Role for ${person.displayName}`}
            size="small"
            items={ROLE_ITEMS}
            value={role}
            onChange={change}
          />
        </span>
        <Button
          size="small"
          variant="tertiary"
          isIconButton
          aria-label={`Remove ${person.displayName}`}
          onPress={remove}
        >
          <FontAwesomeIcon icon={faXmark} />
        </Button>
      </div>
    </li>
  );
}

interface MemberRowProps {
  member: NewMember;
  members: NewMembers;
  onRemove: (person: Person) => void;
}

/** Enter in the search must not submit the form around it. */
const keepEnter = (event: KeyboardEvent) => {
  if (event.key === 'Enter') event.preventDefault();
};

interface PeopleFieldProps {
  finder: PeopleFinder;
  added: readonly NewMember[];
  /** The last add or removal, said while no search has anything to say. */
  change: string;
  onAdd: (person: Person) => void;
  fieldRef: RefObject<HTMLDivElement | null>;
}

function PeopleField({ finder, added, change, onAdd, fieldRef }: Readonly<PeopleFieldProps>) {
  const { text, setText, isSearching, result, notice } = finder;
  const found = useMemo(() => {
    const addedIds = new Set(added.map((member) => member.person.principalId));
    return result?.results.filter((person) => !addedIds.has(person.principalId)) ?? [];
  }, [result, added]);
  return (
    <div className={styles.search}>
      {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only stops Enter bubbling to the form */}
      <div ref={fieldRef} className={styles.searchField} onKeyDown={keepEnter}>
        <TextField
          label="Add people"
          type="search"
          autoComplete="off"
          {...PLACEHOLDER_PROPS}
          iconLeft={SEARCH_ICON}
          value={text}
          onChange={setText}
        />
      </div>
      {isSearching && <p className={styles.hint}>Searching…</p>}
      {notice && <NoticeAlert notice={notice} />}
      {result && <Results found={found} result={result} onAdd={onAdd} />}
      <output className={styles.visuallyHidden} aria-label="People updates">
        {result ? announcement(found, result) : change}
      </output>
    </div>
  );
}

interface NewMembersFieldProps {
  members: NewMembers;
  error: string | undefined;
}

/**
 * The people a new workspace starts with: a search among those who have signed in to the console, and the ones added,
 * each with a role. Focus goes back to the search after an add or a removal, since the button pressed is gone.
 */
export function NewMembersField({ members, error }: Readonly<NewMembersFieldProps>) {
  const { list, add, remove } = members;
  const headingId = useId();
  const errorId = useId();
  const fieldRef = useRef<HTMLDivElement>(null);
  const [change, setChange] = useState('');
  const finder = usePeopleFinder('console');
  const { setText } = finder;
  const settle = useCallback(
    (text: string) => {
      setChange(text);
      setText('');
      fieldRef.current?.querySelector('input')?.focus();
    },
    [setText],
  );
  const onAdd = useCallback(
    (person: Person) => {
      add(person);
      settle(`${person.displayName} added.`);
    },
    [add, settle],
  );
  const onRemove = useCallback(
    (person: Person) => {
      remove(person.principalId);
      settle(`${person.displayName} removed.`);
    },
    [remove, settle],
  );
  return (
    <>
      <PeopleField finder={finder} added={list} change={change} onAdd={onAdd} fieldRef={fieldRef} />
      <fieldset className={styles.members} aria-labelledby={headingId} aria-describedby={error && errorId}>
        <p id={headingId} className={styles.count}>
          Members ({list.length})
        </p>
        {list.length === 0 ? (
          <p className={styles.hint}>No one added yet. The first person you add becomes the admin.</p>
        ) : (
          <ul className={styles.memberList}>
            {list.map((member) => (
              <MemberRow key={member.person.principalId} member={member} members={members} onRemove={onRemove} />
            ))}
          </ul>
        )}
        {error && (
          <p id={errorId} role="alert" className={styles.error}>
            {error}
          </p>
        )}
      </fieldset>
    </>
  );
}
