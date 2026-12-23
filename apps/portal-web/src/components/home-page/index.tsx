import { Heading } from '@repo/design-system/components/heading';
import { Section } from '@repo/design-system/components/section';
import { faChevronRight, FontAwesomeIcon } from '@repo/design-system/icons';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useCallback } from 'react';

import { HOME_FEATURED_SERVICES_COUNT, servicesQueryOptions } from '../../api/services';
import { ContactInformation } from '../contact-information';
import { SERVICE_BC_CONTACTS, SERVICE_BC_HOURS } from '../contact-information/service-bc';
import { FindMoreServices } from '../find-more-services';
import { Link } from '../link';
import { ServiceCard } from '../service-card';
import { ServiceSearch } from '../service-search';
import { NoServices, ServicesError, ServicesLoading } from '../services-state';
import { AccountSection } from './account-section';

import styles from './home-page.module.css';

const CHEVRON = <FontAwesomeIcon icon={faChevronRight} aria-hidden="true" />;
const FEATURED_QUERY = servicesQueryOptions({ page: 1, pageSize: HOME_FEATURED_SERVICES_COUNT });

/** The first services by name, or why there are none to show. */
function FeaturedServices() {
  const { data, error, refetch } = useQuery(FEATURED_QUERY);
  const retry = useCallback(() => void refetch(), [refetch]);
  if (!data) return error ? <ServicesError error={error} onRetry={retry} /> : <ServicesLoading />;
  if (data.items.length === 0) return <NoServices />;
  return (
    <div className={styles['grid']}>
      {data.items.map((service) => (
        <ServiceCard key={service.id} service={service} headingLevel={3} />
      ))}
    </div>
  );
}

interface HomePageProps {
  children?: ReactNode;
}

export function HomePage({ children }: Readonly<HomePageProps>) {
  return (
    <div className={styles['page']}>
      {children}
      <div className={`${styles['hero']} container-title`}>
        <div className={styles['heroInner']}>
          <Heading level={1} className={styles['title']}>
            Access services online
          </Heading>
          <p className={styles['lede']}>Find services, track application statuses and manage your profile</p>
          <ServiceSearch className={styles['search']} />
        </div>
      </div>
      <Section title="Find a service" description="Choose from popular options or browse the full list.">
        <FeaturedServices />
        <div className={styles['actions']}>
          <Link to="/services" isButton buttonVariant="secondary" iconRight={CHEVRON}>
            View all services
          </Link>
        </div>
      </Section>
      <AccountSection />
      <FindMoreServices />
      <ContactInformation description={SERVICE_BC_HOURS} items={SERVICE_BC_CONTACTS} />
    </div>
  );
}
