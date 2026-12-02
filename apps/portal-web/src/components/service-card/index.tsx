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

/** Splits a title so its last word can be kept together with the icon, which then never wraps onto a line alone. */
function splitLastWord(name: string): { leading: string; last: string } {
  const trimmed = name.trim();
  const index = trimmed.lastIndexOf(' ');
  return index === -1
    ? { leading: '', last: trimmed }
    : { leading: `${trimmed.slice(0, index)} `, last: trimmed.slice(index + 1) };
}

/**
 * Displays a published service as an `<article>` card with a linked title (when its HTTPS URL is valid) and a
 * three-line clamped description. The external link icon follows the end of the title, on its last line.
 */
export function ServiceCard({ service, headingLevel = 2 }: Readonly<ServiceCardProps>) {
  const validUrl = trimHttpsUrl(service.url);
  const HeadingTag = headingLevel === 3 ? 'h3' : 'h2';
  const { leading, last } = splitLastWord(service.name);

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
            {leading}
            <span className={styles['lastWord']}>
              {last}
              {EXTERNAL_ICON}
            </span>
          </a>
        ) : (
          service.name
        )}
      </HeadingTag>
      <p className={styles['description']}>{service.description}</p>
    </article>
  );
}
