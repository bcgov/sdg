import { FormattedText } from '@repo/design-system/components/formatted-text';
import type { ReactNode } from 'react';

import { textOf } from '../../api/localized';
import type { ServiceAnswer, ServiceContent } from '../../api/service-content';
import type { ServiceVersion } from '../../api/services';
import { dateTime } from '../feature-flags/labels';
import { UNKNOWN_PERSON } from '../role-history/role-labels';
import {
  channels,
  contacts,
  costs,
  documents,
  Entries,
  labels,
  legislation,
  organizations,
  outputs,
  relatedServices,
  requirements,
} from './guide-entries';
import { durationText, type GuideSection, SECTION_LABELS } from './labels';

import styles from './services.module.css';

const list = (items: readonly ReactNode[]) => (items.length > 0 ? <Entries items={items} /> : null);

/** The rows listed, or the answer in the words residents read; nothing until staff have answered (R9). */
function answered(answer: ServiceAnswer | null, none: string, rows: readonly ReactNode[]): ReactNode {
  if (answer === 'none') return none;
  return answer === 'depends' ? 'Depends on what you use it for.' : list(rows);
}

/** The sections after the name, in the order residents read them (R27), each with its content: null when it has none. */
const SECTIONS: readonly (readonly [GuideSection, (content: ServiceContent) => ReactNode])[] = [
  ['hasCompetentAuthority', ({ hasCompetentAuthority }) => list(organizations(hasCompetentAuthority))],
  ['description', ({ description }) => description && <FormattedText text={textOf(description)} />],
  ['addressee', ({ addressee }) => list(labels(addressee))],
  [
    'holdsRequirement',
    (content) => answered(content.sdg.answers.holdsRequirement, 'There are no requirements.', requirements(content)),
  ],
  ['hasCost', (content) => answered(content.sdg.answers.hasCost, 'There is no cost.', costs(content))],
  [
    'hasInputType',
    (content) => answered(content.sdg.answers.hasInputType, 'No documents are needed.', documents(content)),
  ],
  ['hasChannel', ({ hasChannel }) => list(channels(hasChannel))],
  ['processingTime', ({ processingTime }) => processingTime && durationText(processingTime)],
  ['produces', (content) => list(outputs(content))],
  ['contactPoint', ({ contactPoint }) => list(contacts(contactPoint))],
  ['spatial', ({ spatial }) => list(labels(spatial))],
  ['hasLegalResource', ({ hasLegalResource }) => list(legislation(hasLegalResource))],
  ['isGroupedBy', ({ isGroupedBy }) => list(labels(isGroupedBy))],
  ['relatedService', ({ relatedService }) => list(relatedServices(relatedService))],
];

function Section({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  return (
    <>
      <dt>{title}</dt>
      <dd>{children}</dd>
    </>
  );
}

/**
 * A version's content, read only, in the order residents read it (R27). A section it still needs says so; an optional
 * one with nothing in it is left out, as on the portal.
 */
export function Guide({ version: { content, missing } }: Readonly<{ version: ServiceVersion }>) {
  return (
    <dl className={styles.sections}>
      <Section title="Name">{textOf(content.name)}</Section>
      {SECTIONS.map(([section, show]) => {
        const shown = missing.includes(section) ? (
          <span className={styles.missing}>Missing. Needed before this can be published.</span>
        ) : (
          show(content)
        );
        return (
          shown && (
            <Section key={section} title={SECTION_LABELS[section]}>
              {shown}
            </Section>
          )
        );
      })}
    </dl>
  );
}

/** Who last saved a version, and when. */
export function LastSaved({ version: { editedBy, updatedAt } }: Readonly<{ version: ServiceVersion }>) {
  return (
    <p className={styles.saved}>
      Last saved {editedBy && `by ${editedBy.name ?? UNKNOWN_PERSON} `}on{' '}
      <time dateTime={updatedAt}>{dateTime.format(new Date(updatedAt))}</time>
    </p>
  );
}
