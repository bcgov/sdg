import { Link } from '@repo/design-system/components/link';
import { faArrowUpRightFromSquare, faChevronRight, FontAwesomeIcon } from '@repo/design-system/icons';

import { type PublishedService, trimHttpsUrl } from '../../api/services';

import styles from './service-card.module.css';

const CHEVRON_ICON = <FontAwesomeIcon icon={faChevronRight} className={styles['chevron']} aria-hidden="true" />;
const EXTERNAL_ICON = <FontAwesomeIcon icon={faArrowUpRightFromSquare} aria-hidden="true" />;

export interface ServiceCardProps {
  service: PublishedService;
  /** Heading level for the card title: `2` on the Services page, `3` inside a titled Home section. */
  headingLevel?: 2 | 3;
}

/**
 * Displays a published service as an `<article>` card with a linked title (when its HTTPS URL is valid), a three-line
 * clamped description, and a bottom-aligned "Get started" button link.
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
            {CHEVRON_ICON}
          </a>
        ) : (
          service.name
        )}
      </HeadingTag>
      <p className={styles['description']}>{service.description}</p>
      {validUrl && (
        <footer className={styles['actions']}>
          <Link
            href={validUrl}
            target="_blank"
            rel="noopener noreferrer"
            isButton
            buttonVariant="secondary"
            size="small"
            iconRight={EXTERNAL_ICON}
            ariaLabel={`Get started with ${service.name} (opens in a new tab)`}
          >
            Get started
          </Link>
        </footer>
      )}
    </article>
  );
}
