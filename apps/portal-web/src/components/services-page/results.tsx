import { Tab, TabList, TabPanel, Tabs } from '@repo/design-system/components/tabs';
import { faMagnifyingGlass, FontAwesomeIcon } from '@repo/design-system/icons';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { type ReactNode, useCallback } from 'react';

import { SERVICES_PAGE_SIZE, type ServiceList, servicesQueryOptions } from '../../api/services';
import { ServiceCard } from '../service-card';
import { NoServices, ServicesError, ServicesLoading } from '../services-state';
import { ServicesPagination } from './pagination';

import styles from './services-page.module.css';

/** A short list, so the Bookmarks tab reads differently from All Services until bookmarks exist. */
const BOOKMARK_PLACEHOLDER_COUNT = 3;
const EMPTY_SEARCH_ICON = (
  <FontAwesomeIcon icon={faMagnifyingGlass} className={styles['emptyIcon']} aria-hidden="true" />
);

interface PlaceholderCardsProps {
  count: number;
  testId: string;
}

/** Holds the space for bookmark cards; decorative until bookmarking exists. */
function PlaceholderCards({ count, testId }: Readonly<PlaceholderCardsProps>) {
  return (
    <div className={styles['cards']} data-testid={testId} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles['placeholder']} />
      ))}
    </div>
  );
}

interface ServiceCardsProps {
  list: ServiceList;
  onPageChange: (page: number) => void;
}

/** One page of cards and its pagination, which shows the page the API answered rather than the one the URL asks for. */
function ServiceCards({ list, onPageChange }: Readonly<ServiceCardsProps>) {
  const { items, total, limit, offset } = list;
  const summary = `Showing results ${offset + 1} - ${offset + items.length} of ${total} ${total === 1 ? 'service' : 'services'}`;
  return (
    <>
      <div className={styles['cards']} data-testid="service-cards">
        {items.map((service) => (
          <ServiceCard key={service.id} service={service} />
        ))}
      </div>
      <ServicesPagination
        pageCount={Math.ceil(total / limit)}
        currentPage={offset / limit + 1}
        onPageChange={onPageChange}
        summary={summary}
      />
    </>
  );
}

function NoResults() {
  return (
    <div className={styles['emptyState']}>
      {EMPTY_SEARCH_ICON}
      <h2 className={styles['emptyTitle']}>No Results</h2>
      <p className={styles['emptyDescription']}>
        We couldn&apos;t find any services which match your search term. Modify your search term and try again.
      </p>
    </div>
  );
}

interface AllServicesProps {
  query?: string;
  /** 1-based. */
  page: number;
}

/** The published services that match the search, a page at a time. The last results stay up while others load. */
export function AllServices({ query, page }: Readonly<AllServicesProps>) {
  const navigate = useNavigate();
  const { data, error, isPlaceholderData, refetch } = useQuery(
    servicesQueryOptions({ page, pageSize: SERVICES_PAGE_SIZE, q: query }),
  );
  const retry = useCallback(() => void refetch(), [refetch]);
  const goToPage = useCallback(
    (next: number) => void navigate({ to: '/services', search: { q: query, page: next > 1 ? next : undefined } }),
    [navigate, query],
  );

  let content: ReactNode;
  if (data && data.total > 0) content = <ServiceCards list={data} onPageChange={goToPage} />;
  // An empty list kept from another search says nothing about this one.
  else if (data && !isPlaceholderData) content = query ? <NoResults /> : <NoServices />;
  else if (error) content = <ServicesError error={error} query={query} onRetry={retry} />;
  else content = <ServicesLoading />;
  return <div className={styles['results']}>{content}</div>;
}

/** The resident's bookmarked services, in the same layout. Placeholders only: bookmarking isn't built yet. */
function BookmarkResults() {
  return (
    <div className={styles['results']}>
      <PlaceholderCards count={BOOKMARK_PLACEHOLDER_COUNT} testId="bookmark-placeholders" />
      <ServicesPagination pageCount={1} summary="Showing results 1 - 3 of 3 bookmarks" />
    </div>
  );
}

export type ServicesTab = 'all' | 'bookmarks';

const TAB_PATHS = { all: '/services', bookmarks: '/services/bookmarks' } as const satisfies Record<ServicesTab, string>;

const isServicesTab = (key: unknown): key is ServicesTab => key === 'all' || key === 'bookmarks';

interface ServicesTabsProps {
  /** The tab the URL names; choosing the other one navigates to its path. */
  selected: ServicesTab;
  /** Content for the All Services tab panel. */
  children: ReactNode;
}

/**
 * Signed-in residents switch between All Services (`/services`) and their Bookmarks (`/services/bookmarks`); the URL
 * holds the choice, so either can be linked to. The tab row's rule is the page's separator.
 */
export function ServicesTabs({ selected, children }: Readonly<ServicesTabsProps>) {
  const navigate = useNavigate();
  const select = useCallback(
    (key: unknown) => {
      if (isServicesTab(key) && key !== selected) void navigate({ to: TAB_PATHS[key] });
    },
    [navigate, selected],
  );
  return (
    <Tabs selectedKey={selected} onSelectionChange={select}>
      <TabList aria-label="Services">
        <Tab id="all">All Services</Tab>
        <Tab id="bookmarks">Bookmarks</Tab>
      </TabList>
      <TabPanel id="all">{children}</TabPanel>
      <TabPanel id="bookmarks">
        <BookmarkResults />
      </TabPanel>
    </Tabs>
  );
}
