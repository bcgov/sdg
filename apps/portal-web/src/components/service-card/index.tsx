import { Link } from '@repo/design-system/components/link';
import { faArrowUpRightFromSquare, FontAwesomeIcon } from '@repo/design-system/icons';

import { type PublishedService, trimHttpsUrl } from '../../api/services';

import styles from './service-card.module.css';

const EXTERNAL_ICON = (
  <FontAwesomeIcon icon={faArrowUpRightFromSquare} className={styles['externalIcon']} aria-hidden="true" />
);
/** The design's 16px chevron (Material `chevron_right` at two-thirds scale), drawn in the text colour. */
const APPLY_ICON = (
  <svg className={styles['applyIcon']} width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
    <path d="M6.67 4 5.73 4.94 8.78 8 5.73 11.06 6.67 12l4-4z" fill="currentColor" />
  </svg>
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
 * Displays a published service as an `<article>` card with a title linked to `links.homepage` (when its HTTPS URL is
 * valid) and a three-line clamped description. The external link icon follows the end of the title, on its last line.
 * A valid HTTPS `links.apply` adds a small secondary Apply button-styled link (matching the header's Log In) that opens the application in the same tab.
 */
export function ServiceCard({ service, headingLevel = 2 }: Readonly<ServiceCardProps>) {
  const validUrl = trimHttpsUrl(service.links.homepage);
  const applyUrl = trimHttpsUrl(service.links.apply);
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
      {applyUrl && (
        <div className={styles['actions']}>
          <Link
            href={applyUrl}
            isButton
            buttonVariant="secondary"
            size="small"
            iconRight={APPLY_ICON}
            ariaLabel={`Apply: ${service.name}`}
          >
            Apply
          </Link>
        </div>
      )}
    </article>
  );
}
