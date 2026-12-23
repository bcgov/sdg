import { FormattedText } from '@repo/design-system/components/formatted-text';
import { Section } from '@repo/design-system/components/section';
import { Fragment, useMemo } from 'react';

import type { Answer, Organization, ServiceGuide } from '../../api/service-guide';
import { trimHttpsUrl } from '../../api/services';
import { NewTabLink } from '../new-tab-link';
import { PageLayout } from '../page-layout';
import { Channels } from './channels';
import { Contacts } from './contacts';
import { formatCost, formatDuration } from './format';
import { Labels, Legislation, RelatedServices, type Row, Rows } from './lists';

import styles from './service-guide.module.css';

const DEPENDS = 'Depends on what you use it for.';

interface AnsweredSectionProps {
  title: string;
  answer: Answer | null;
  /** The words for an answer of "none". */
  none: string;
  rows: readonly Row[];
}

/** Eligibility, cost or documents: the rows listed, or the answer in words. Unanswered never reads as "none" (R9). */
function AnsweredSection({ title, answer, none, rows }: Readonly<AnsweredSectionProps>) {
  if (answer === null) return null;
  return (
    <Section title={title}>
      {answer === 'listed' ? <Rows rows={rows} /> : <p>{answer === 'none' ? none : DEPENDS}</p>}
    </Section>
  );
}

function ProvidedBy({ organizations }: Readonly<{ organizations: readonly Organization[] }>) {
  return (
    <span className={styles['organizations']}>
      Provided by{' '}
      {organizations.map(({ id, prefLabel, homepage }, index) => {
        const href = trimHttpsUrl(homepage);
        return (
          <Fragment key={id}>
            {index > 0 && ', '}
            {href ? <NewTabLink href={href}>{prefLabel.en}</NewTabLink> : prefLabel.en}
          </Fragment>
        );
      })}
    </span>
  );
}

const requirementRows = ({ holdsRequirement }: ServiceGuide): Row[] =>
  holdsRequirement.map(({ type, description }) => ({ title: type.prefLabel.en, text: description }));

const costRows = ({ hasCost }: ServiceGuide): Row[] =>
  hasCost.map(({ hasValue, description }) => ({
    title: hasValue === null ? undefined : formatCost(hasValue),
    text: description,
  }));

const documentRows = ({ hasInputType }: ServiceGuide): Row[] =>
  hasInputType.map(({ type, description, sdg }) => ({
    title: (type?.prefLabel ?? sdg.customName)?.en,
    text: description,
  }));

const outputRows = ({ produces }: ServiceGuide): Row[] =>
  produces.map(({ type, name, description }) => ({ title: name.en, note: type.prefLabel.en, text: description }));

/** The sections every guide has, in R27's order. */
function RequiredSections({ guide }: Readonly<{ guide: ServiceGuide }>) {
  const { answers } = guide.sdg;
  return (
    <>
      <Section title="Who it’s for">
        <Labels values={guide.addressee} />
      </Section>
      <AnsweredSection
        title="Eligibility"
        answer={answers.holdsRequirement}
        none="There are no requirements."
        rows={requirementRows(guide)}
      />
      <AnsweredSection title="Cost" answer={answers.hasCost} none="There is no cost." rows={costRows(guide)} />
      <AnsweredSection
        title="Documents needed"
        answer={answers.hasInputType}
        none="No documents are needed."
        rows={documentRows(guide)}
      />
      <Section title="Ways to access it">
        <Channels channels={guide.hasChannel} />
      </Section>
    </>
  );
}

/** The sections a service may leave empty: each shows only when it has content (R27). */
function OptionalSections({ guide }: Readonly<{ guide: ServiceGuide }>) {
  const processingTime = formatDuration(guide.processingTime);
  const sections = [
    { title: 'Processing time', content: processingTime && <p>{processingTime}</p> },
    { title: 'What you receive', content: guide.produces.length > 0 && <Rows rows={outputRows(guide)} /> },
    { title: 'Contact', content: guide.contactPoint.length > 0 && <Contacts contacts={guide.contactPoint} /> },
    { title: 'Where it’s available', content: guide.spatial.length > 0 && <Labels values={guide.spatial} /> },
    {
      title: 'Legislation',
      content: guide.hasLegalResource.length > 0 && <Legislation resources={guide.hasLegalResource} />,
    },
    {
      title: 'Life or business events',
      content: guide.isGroupedBy.length > 0 && <Labels values={guide.isGroupedBy} />,
    },
    {
      title: 'Related services',
      content: guide.relatedService.length > 0 && <RelatedServices services={guide.relatedService} />,
    },
  ];
  return sections.map(({ title, content }) =>
    content ? (
      <Section key={title} title={title}>
        {content}
      </Section>
    ) : null,
  );
}

export function Guide({ guide }: Readonly<{ guide: ServiceGuide }>) {
  const { name, hasCompetentAuthority } = guide;
  const providedBy = useMemo(() => <ProvidedBy organizations={hasCompetentAuthority} />, [hasCompetentAuthority]);
  return (
    <PageLayout title={name.en} subtitle={providedBy}>
      <div className={styles['sections']}>
        {guide.description && <FormattedText text={guide.description.en} />}
        <RequiredSections guide={guide} />
        <OptionalSections guide={guide} />
      </div>
    </PageLayout>
  );
}
