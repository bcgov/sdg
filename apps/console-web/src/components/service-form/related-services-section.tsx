import { Button } from '@repo/design-system/components/button';
import { TextField } from '@repo/design-system/components/text-field';
import { faMagnifyingGlass, faXmark, FontAwesomeIcon } from '@repo/design-system/icons';
import { useQuery } from '@tanstack/react-query';
import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { textOf } from '../../api/localized';
import { type PublishedService, publishedServicesQueryOptions } from '../../api/published-services';
import {
  MIN_QUERY_LENGTH,
  SEARCH_DEBOUNCE_MS,
  searchFailure,
  useDebouncedValue,
} from '../feature-flags/use-people-finder';
import { NoticeAlert } from '../service-clients/notice';
import { focusInside } from './focus';
import { useForm } from './form-context';
import { ROWS_MAX } from './form-limits';
import type { ChosenService } from './form-values';
import { Section } from './section';

import styles from './service-form.module.css';

const SEARCH_ICON = <FontAwesomeIcon icon={faMagnifyingGlass} />;

/** Enter in the search must not save the form around it. */
const keepEnter: ComponentProps<typeof TextField>['onKeyDown'] = (event) => {
  if (event.key === 'Enter') event.preventDefault();
};

function useServiceSearch(typed: string) {
  const query = useDebouncedValue(typed, SEARCH_DEBOUNCE_MS);
  const isReady = query.length >= MIN_QUERY_LENGTH;
  const { data, error, isFetching, refetch } = useQuery({ ...publishedServicesQueryOptions(query), enabled: isReady });
  const retry = useCallback(() => void refetch(), [refetch]);
  const isCurrent = typed === query && isReady && !isFetching;
  return {
    isSearching: typed.length >= MIN_QUERY_LENGTH && !isCurrent,
    result: isCurrent && !error ? data : undefined,
    notice: isCurrent && error ? searchFailure(error, retry) : null,
  };
}

function ResultButton({
  found,
  onAdd,
}: Readonly<{ found: PublishedService; onAdd: (found: PublishedService) => void }>) {
  const add = useCallback(() => onAdd(found), [found, onAdd]);
  return (
    <li>
      <Button size="small" variant="tertiary" aria-label={`Add ${textOf(found.name)}`} onPress={add}>
        <span className={styles.resultName}>{textOf(found.name)}</span>
        <span className={styles.resultAdd}>Add</span>
      </Button>
    </li>
  );
}

function resultText(offered: number, matching: number, hasMore: boolean): string {
  if (matching === 0) return 'No published service matches that search.';
  if (offered === 0 && !hasMore) return 'Every service that matches is already added, or is this one.';
  return hasMore ? 'More services match. Refine your search to find others.' : '';
}

interface SearchProps {
  excluded: readonly string[];
  onAdd: (found: PublishedService) => void;
}

/** Finds published services in every workspace by name or description. */
function ServiceSearch({ excluded, onAdd }: Readonly<SearchProps>) {
  const [text, setText] = useState('');
  const { isSearching, result, notice } = useServiceSearch(text.trim());
  const offered = result?.items.filter(({ id }) => !excluded.includes(id)) ?? [];
  const add = useCallback(
    (found: PublishedService) => {
      setText('');
      onAdd(found);
    },
    [onAdd],
  );
  const results = useRef<HTMLUListElement>(null);
  // The page grows for them at its end, under the save bar.
  const found = offered.length;
  useEffect(() => {
    if (found > 0) results.current?.scrollIntoView({ block: 'nearest' });
  }, [found]);
  const said = result ? resultText(found, result.items.length, result.total > result.items.length) : '';
  return (
    <>
      <TextField
        size="small"
        label="Find a published service to add"
        type="search"
        autoComplete="off"
        iconLeft={SEARCH_ICON}
        value={text}
        onChange={setText}
        onKeyDown={keepEnter}
      />
      {isSearching && <p className={styles.hint}>Searching…</p>}
      {notice && <NoticeAlert notice={notice} />}
      {found > 0 && (
        <ul ref={results} className={styles.results} aria-label="Services found">
          {offered.map((service) => (
            <ResultButton key={service.id} found={service} onAdd={add} />
          ))}
        </ul>
      )}
      <output className={styles.hint} aria-label="Search results">
        {said || (found > 0 && <span className={styles.visuallyHidden}>{found} found.</span>)}
      </output>
    </>
  );
}

interface AddedProps {
  service: ChosenService;
  onRemove: (service: ChosenService) => void;
}

function AddedService({ service, onRemove }: Readonly<AddedProps>) {
  const remove = useCallback(() => onRemove(service), [service, onRemove]);
  return (
    <li className={styles.added}>
      <span>{service.name}</span>
      <Button size="small" variant="tertiary" isIconButton aria-label={`Remove ${service.name}`} onPress={remove}>
        <FontAwesomeIcon icon={faXmark} />
      </Button>
    </li>
  );
}

/** Services to read about as well. Focus goes back to the search after each change, since the button pressed is gone. */
export function RelatedServicesSection() {
  const { serviceId, values, edits, announce } = useForm();
  const { relatedService: added } = values;
  const search = useRef<HTMLDivElement>(null);
  const settle = useCallback(
    (services: readonly ChosenService[], said: string) => {
      edits.set('relatedService', { relatedService: services });
      announce(said);
      focusInside(search.current);
    },
    [announce, edits],
  );
  const add = useCallback(
    ({ id, name }: PublishedService) => settle([...added, { id, name: textOf(name) }], `${textOf(name)} added.`),
    [added, settle],
  );
  const remove = useCallback(
    ({ id, name }: ChosenService) =>
      settle(
        added.filter((service) => service.id !== id),
        `${name} removed.`,
      ),
    [added, settle],
  );
  const excluded = useMemo(() => [serviceId, ...added.map(({ id }) => id)], [serviceId, added]);
  const isFull = added.length >= ROWS_MAX;
  return (
    <Section id="relatedService" hint="Other published services someone may need as well.">
      {added.length > 0 && (
        <ul className={styles.addedList} aria-label="Related services added">
          {added.map((service) => (
            <AddedService key={service.id} service={service} onRemove={remove} />
          ))}
        </ul>
      )}
      <div ref={search} className={styles.search} tabIndex={-1}>
        {isFull ? (
          <p className={styles.hint}>That is the most there can be ({ROWS_MAX}).</p>
        ) : (
          <ServiceSearch excluded={excluded} onAdd={add} />
        )}
      </div>
    </Section>
  );
}
