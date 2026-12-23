import { FormattedText } from '@repo/design-system/components/formatted-text';
import { useMemo } from 'react';

import type { Coded, LegalResource, ServiceGuide } from '../../api/service-guide';
import { type LocalizedText, trimHttpsUrl } from '../../api/services';
import { Link } from '../link';
import { NewTabLink } from '../new-tab-link';
import { EXTERNAL_ICON } from './external-icon';
import { numbered } from './numbered';

import styles from './service-guide.module.css';

/** What a list entry says: a title, a note beside it and longer text, each optional. */
export interface Row {
  title?: string;
  note?: string;
  text: LocalizedText | null;
}

/** Entries with details, e.g. each document needed. */
export function Rows({ rows }: Readonly<{ rows: readonly Row[] }>) {
  return (
    <ul className={styles['rows']}>
      {numbered(rows).map(({ position, item: { title, note, text } }) => (
        <li key={position} className={styles['row']}>
          {title !== undefined && (
            <div className={styles['cell']}>
              <p className={styles['rowTitle']}>{title}</p>
              {note !== undefined && <p className={styles['note']}>{note}</p>}
            </div>
          )}
          {text && (
            <div className={styles['cell']}>
              <FormattedText text={text.en} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Labels from a B.C. list, e.g. who the service is for. */
export function Labels({ values }: Readonly<{ values: readonly Coded[] }>) {
  return (
    <ul className={styles['labels']}>
      {values.map(({ id, prefLabel }) => (
        <li key={id}>{prefLabel.en}</li>
      ))}
    </ul>
  );
}

export function Legislation({ resources }: Readonly<{ resources: readonly LegalResource[] }>) {
  return (
    <ul className={styles['labels']}>
      {numbered(resources).map(({ position, item: { name, url } }) => {
        const href = trimHttpsUrl(url);
        return (
          <li key={position}>
            {href ? (
              <NewTabLink href={href} iconRight={EXTERNAL_ICON}>
                {name.en}
              </NewTabLink>
            ) : (
              name.en
            )}
          </li>
        );
      })}
    </ul>
  );
}

type RelatedService = ServiceGuide['relatedService'][number];

function RelatedServiceLink({ service }: Readonly<{ service: RelatedService }>) {
  const params = useMemo(() => ({ serviceId: service.id }), [service.id]);
  return (
    <Link to="/services/$serviceId" params={params}>
      {service.name.en}
    </Link>
  );
}

export function RelatedServices({ services }: Readonly<{ services: readonly RelatedService[] }>) {
  return (
    <ul className={styles['related']}>
      {services.map((service) => (
        <li key={service.id}>
          <RelatedServiceLink service={service} />
        </li>
      ))}
    </ul>
  );
}
