import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

import { SERVICES } from '../../api/services';
import { useCurrentUser } from '../../auth/use-current-user';
import { ServiceSearch } from '../service-search';
import { AllServicesResults, type ServicesTab, ServicesTabs } from './results';
import { StillLooking } from './still-looking';

import styles from './services-page.module.css';

interface ServicesPageProps {
  /** The search the visitor arrived with, shown in the field. */
  query?: string;
  /** The 1-based page number from the URL (`?page=`). */
  page?: number;
  /** The signed-in resident's tab, from the URL: `/services` or `/services/bookmarks`. */
  tab: ServicesTab;
}

/**
 * The Services page: page header with search, a grid of service cards, pagination, and a way to get help.
 * A signed-in resident also gets All Services and Bookmarks tabs above the cards, each with its own URL.
 */
export function ServicesPage({ query, page = 1, tab }: Readonly<ServicesPageProps>) {
  const navigate = useNavigate();
  const { data: user } = useCurrentUser();
  const isSignedIn = Boolean(user);

  const handleClear = useCallback(() => {
    if (query) void navigate({ to: '/services', search: {} });
  }, [navigate, query]);

  const handlePageChange = useCallback(
    (nextPage: number) => {
      void navigate({
        to: '/services',
        search: {
          q: query || undefined,
          page: nextPage > 1 ? nextPage : undefined,
        },
      });
    },
    [navigate, query],
  );

  const allServices = (
    <AllServicesResults query={query} page={page} onPageChange={handlePageChange} services={SERVICES} />
  );

  return (
    <div className={styles['primary']}>
      {/* Signed in, the tab row's rule takes the place of the header's. */}
      <header className={`${styles['header']} ${isSignedIn ? styles['headerAboveTabs'] : ''}`}>
        <h1 className={styles['title']}>Services</h1>
        <p className={styles['description']}>Find online application forms, service websites and government apps.</p>
        <ServiceSearch defaultQuery={query} onClear={handleClear} />
      </header>
      {isSignedIn ? <ServicesTabs selected={tab}>{allServices}</ServicesTabs> : allServices}
      <StillLooking />
    </div>
  );
}
