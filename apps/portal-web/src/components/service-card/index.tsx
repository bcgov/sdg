import { faArrowUpRightFromSquare, FontAwesomeIcon } from '@repo/design-system/icons';

import { type PublishedService, trimHttpsUrl } from '../../api/services';

import styles from './service-card.module.css';

const EXTERNAL_ICON = (
  <FontAwesomeIcon icon={faArrowUpRightFromSquare} className={styles['externalIcon']} aria-hidden="true" />
);

export interface ServiceCardProps {
  service: PublishedService;
  /** Heading level for the card title: `2` on the Services page, `3` inside a titled Home section. */
  headingLevel?: 2 | 3;
}

/**
 * Displays a published service as an `<article>` card with a linked title (when its HTTPS URL is valid) and a
 * three-line clamped description.
 */
export function ServiceCard({ service, headingLevel = 2 }: Readonly<ServiceCardProps>) {
  const validUrl = trimHttpsUrl(service.url);
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';

  return (
    <article className={styles['card']}>
      <HeadingTag className={styles['title']}>
        {validUrl ? (
          <a
            href={validUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles['titleLink']}
            aria-label={`${service.name} (opens in a new tab)`}
          >
            <span>{service.name}</span>
            {EXTERNAL_ICON}
          </a>
        ) : (
          service.name
        )}
      </HeadingTag>
      <p className={styles['description']}>{service.description}</p>
    </article>
  );
}
