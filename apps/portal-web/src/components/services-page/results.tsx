import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Tab, TabList, TabPanel, Tabs } from '@repo/design-system/components/tabs';
import { faMagnifyingGlass, FontAwesomeIcon } from '@repo/design-system/icons';
import { useNavigate } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

import { filterServices, paginateServices, type PublishedService } from '../../api/services';
import { ServiceCard } from '../service-card';
import { ServicesPagination } from './pagination';

import styles from './services-page.module.css';

/** A short list, so the Bookmarks tab reads differently from All Services until bookmarks exist. */
const BOOKMARK_PLACEHOLDER_COUNT = 3;
const EMPTY_SEARCH_ICON = (
  <FontAwesomeIcon icon={faMagnifyingGlass} className={styles['emptyIcon']} aria-hidden="true" />
);

interface PlaceholderCardsProps {
  count: number;
  /** Three a row on wide screens, for when the sidebar is collapsed. */
  isWide: boolean;
  testId: string;
}

/** Holds the space for bookmark cards; decorative until bookmarking exists. */
function PlaceholderCards({ count, isWide, testId }: Readonly<PlaceholderCardsProps>) {
  return (
    <div className={`${styles['cards']} ${isWide ? styles['cardsWide'] : ''}`} data-testid={testId} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <div key={index} className={styles['placeholder']} />
      ))}
    </div>
  );
}

export interface AllServicesResultsProps {
  isWide: boolean;
  query?: string;
  page?: number;
  onPageChange?: (page: number) => void;
  services?: readonly PublishedService[];
  isLoading?: boolean;
  error?: unknown;
  onRetry?: () => void;
}

/**
 * Every service: evaluates error, loading, empty (search vs empty catalogue), and paginated card grid in strict order.
 */
export function AllServicesResults({
  isWide,
  query,
  page = 1,
  onPageChange,
  services,
  isLoading = false,
  error,
  onRetry,
}: Readonly<AllServicesResultsProps>) {
  const retryButton = useMemo(
    () => (
      <Button variant="secondary" size="small" onPress={onRetry}>
        Try again
      </Button>
    ),
    [onRetry],
  );

  if (error) {
    return (
      <div className={styles['results']}>
        <InlineAlert
          variant="danger"
          role="alert"
          title="Could not load services"
          description="Services couldn't be loaded right now. Try again in a moment."
          buttons={retryButton}
        />
      </div>
    );
  }

  if (isLoading && (!services || services.length === 0)) {
    return (
      <div className={styles['results']}>
        <output className={styles['statusMessage']}>Loading services…</output>
      </div>
    );
  }

  const trimmedQuery = query?.trim() ?? '';
  const filtered = filterServices(services ?? [], trimmedQuery);
  const { items, total, page: clampedPage, pageCount, start, end } = paginateServices(filtered, page);

  if (total === 0) {
    return (
      <div className={styles['results']}>
        <div className={styles['emptyState']}>
          {trimmedQuery ? (
            <>
              {EMPTY_SEARCH_ICON}
              <h2 className={styles['emptyTitle']}>No Results</h2>
              <p className={styles['emptyDescription']}>
                We couldn&apos;t find any services which match your search term. Modify your search term and try again.
              </p>
            </>
          ) : (
            <p className={styles['statusMessage']}>No services are published yet.</p>
          )}
        </div>
      </div>
    );
  }

  const summary = `Showing results ${start} - ${end} of ${total} ${total === 1 ? 'service' : 'services'}`;

  return (
    <div className={styles['results']}>
      <div className={`${styles['cards']} ${isWide ? styles['cardsWide'] : ''}`} data-testid="service-cards">
        {items.map((service) => (
          <ServiceCard key={service.id} service={service} />
        ))}
      </div>
      <ServicesPagination
        pageCount={pageCount}
        currentPage={clampedPage}
        onPageChange={onPageChange}
        summary={summary}
      />
    </div>
  );
}

/** The resident's bookmarked services, in the same layout. Placeholders only: bookmarking isn't built yet. */
function BookmarkResults({ isWide }: Readonly<{ isWide: boolean }>) {
  return (
    <div className={styles['results']}>
      <PlaceholderCards count={BOOKMARK_PLACEHOLDER_COUNT} isWide={isWide} testId="bookmark-placeholders" />
      <ServicesPagination pageCount={1} summary="Showing results 1 - 3 of 3 bookmarks" />
    </div>
  );
}

export type ServicesTab = 'all' | 'bookmarks';

const TAB_PATHS = { all: '/services', bookmarks: '/services/bookmarks' } as const satisfies Record<ServicesTab, string>;

const isServicesTab = (key: unknown): key is ServicesTab => key === 'all' || key === 'bookmarks';

interface ServicesTabsProps extends AllServicesResultsProps {
  /** The tab the URL names; choosing the other one navigates to its path. */
  selected: ServicesTab;
}

/**
 * Signed-in residents switch between All Services (`/services`) and their Bookmarks (`/services/bookmarks`); the URL
 * holds the choice, so either can be linked to. The tab row's rule is the page's separator.
 */
export function ServicesTabs({
  isWide,
  selected,
  query,
  page,
  onPageChange,
  services,
  isLoading,
  error,
  onRetry,
}: Readonly<ServicesTabsProps>) {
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
      <TabPanel id="all">
        <AllServicesResults
          isWide={isWide}
          query={query}
          page={page}
          onPageChange={onPageChange}
          services={services}
          isLoading={isLoading}
          error={error}
          onRetry={onRetry}
        />
      </TabPanel>
      <TabPanel id="bookmarks">
        <BookmarkResults isWide={isWide} />
      </TabPanel>
    </Tabs>
  );
}
