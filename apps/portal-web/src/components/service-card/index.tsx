import { Link } from '@tanstack/react-router';
import { useMemo } from 'react';

import type { ServiceSummary } from '../../api/services';

import styles from './service-card.module.css';

export interface ServiceCardProps {
  service: ServiceSummary;
  /** Heading level for the card title: `2` on the Services page, `3` inside a titled Home section. */
  headingLevel?: 2 | 3;
}

/** A published service as an `<article>` card: its title, linked to its guide, and a three-line clamped description. */
export function ServiceCard({ service, headingLevel = 2 }: Readonly<ServiceCardProps>) {
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';
  const params = useMemo(() => ({ serviceId: service.id }), [service.id]);

  return (
    <article className={styles['card']}>
      <HeadingTag className={styles['title']}>
        <Link to="/services/$serviceId" params={params} className={styles['titleLink']}>
          {service.name.en}
        </Link>
      </HeadingTag>
      {service.description && <p className={styles['description']}>{service.description.en}</p>}
    </article>
  );
}
