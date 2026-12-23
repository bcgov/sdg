import { faMagnifyingGlass, FontAwesomeIcon } from '@repo/design-system/icons';
import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';

import { type ServiceSummary, trimHttpsUrl } from '../../api/services';
import { NewTabLink } from '../new-tab-link';
import { openingText } from './opening-text';

import styles from './service-card.module.css';

export interface ServiceCardProps {
  service: ServiceSummary;
  /** Heading level for the card title: `2` on the Services page, `3` inside a titled Home section. */
  headingLevel?: 2 | 3;
}

/**
 * A published service as an `<article>` card: its title, which opens the service itself in a new tab (or its guide when
 * it has no web address), an icon that opens its guide, and a three-line clamped description.
 */
export function ServiceCard({ service, headingLevel = 2 }: Readonly<ServiceCardProps>) {
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';
  const params = useMemo(() => ({ serviceId: service.id }), [service.id]);
  const href = trimHttpsUrl(service.sdg.accessURL);
  const name = service.name.en;

  return (
    <article className={styles['card']}>
      <div className={styles['header']}>
        <HeadingTag className={styles['title']}>
          {href ? (
            <NewTabLink href={href} className={styles['titleLink']}>
              {name}
            </NewTabLink>
          ) : (
            <Link to="/services/$serviceId" params={params} className={styles['titleLink']}>
              {name}
            </Link>
          )}
        </HeadingTag>
        <Link
          to="/services/$serviceId"
          params={params}
          className={styles['detailsLink']}
          aria-label={`View details of ${name}`}
          title="View details"
        >
          <FontAwesomeIcon icon={faMagnifyingGlass} aria-hidden="true" />
        </Link>
      </div>
      {service.description && <p className={styles['description']}>{openingText(service.description.en)}</p>}
    </article>
  );
}
