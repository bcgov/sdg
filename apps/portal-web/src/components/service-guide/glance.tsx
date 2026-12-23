import { faBuildingColumns, faClock, faDollarSign, faUsers, type IconDefinition } from '@repo/design-system/icons';
import { Fragment, type ReactNode } from 'react';

import type { Organization, ServiceGuide } from '../../api/service-guide';
import { trimHttpsUrl } from '../../api/services';
import { NewTabLink } from '../new-tab-link';
import { costRange, formatDuration } from './format';
import { IconTile } from './icon-tile';

import styles from './service-guide.module.css';

function Organizations({ organizations }: Readonly<{ organizations: readonly Organization[] }>) {
  return organizations.map(({ id, prefLabel, homepage }, index) => {
    const href = trimHttpsUrl(homepage);
    return (
      <Fragment key={id}>
        {index > 0 && ', '}
        {href ? <NewTabLink href={href}>{prefLabel.en}</NewTabLink> : prefLabel.en}
      </Fragment>
    );
  });
}

/** The cost in a few words; the Cost section has the details. Unanswered never reads as "none" (R9). */
function costInBrief({ hasCost, sdg }: ServiceGuide): string | undefined {
  const answer = sdg.answers.hasCost;
  if (answer === null) return undefined;
  if (answer === 'none') return 'No cost';
  if (answer === 'depends') return 'Depends on use';
  return costRange(hasCost.map(({ hasValue }) => hasValue));
}

interface Fact {
  label: string;
  icon: IconDefinition;
  value: ReactNode;
  isWide?: boolean;
}

/** The answers most residents look for first, each only when the service has it. */
export function Glance({ guide }: Readonly<{ guide: ServiceGuide }>) {
  const facts: Fact[] = [
    { label: 'Who it’s for', icon: faUsers, value: guide.addressee.map(({ prefLabel }) => prefLabel.en).join(', ') },
    { label: 'Cost', icon: faDollarSign, value: costInBrief(guide) },
    { label: 'Processing time', icon: faClock, value: formatDuration(guide.processingTime) },
    {
      label: 'Provided by',
      icon: faBuildingColumns,
      value: guide.hasCompetentAuthority.length > 0 && <Organizations organizations={guide.hasCompetentAuthority} />,
      isWide: true,
    },
  ];
  return (
    <dl className={styles['glance']}>
      {facts
        .filter(({ value }) => Boolean(value))
        .map(({ label, icon, value, isWide }) => (
          <div key={label} className={styles['fact']} data-wide={isWide}>
            <dt className={styles['factLabel']}>
              <IconTile icon={icon} />
              {label}
            </dt>
            <dd className={styles['factValue']}>{value}</dd>
          </div>
        ))}
    </dl>
  );
}
