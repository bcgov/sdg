import { FormattedText } from '@repo/design-system/components/formatted-text';
import { Section } from '@repo/design-system/components/section';
import {
  faAward,
  faCalendarDay,
  faCircleInfo,
  faDollarSign,
  faFileLines,
  faLayerGroup,
  faListCheck,
  faLocationDot,
  faPhone,
  faRightToBracket,
  faScaleBalanced,
} from '@repo/design-system/icons';
import { type ReactNode, useMemo } from 'react';

import type { Answer, ServiceGuide } from '../../api/service-guide';
import { Link } from '../link';
import { OnThisPage, type PageSection } from '../on-this-page';
import { PageLayout } from '../page-layout';
import { Channels, OnlineServiceLink } from './channels';
import { Contacts } from './contacts';
import { formatCost } from './format';
import { Glance } from './glance';
import { Labels, Legislation, RelatedServices, type Row, Rows } from './lists';

import styles from './service-guide.module.css';

const DEPENDS = 'Depends on what you use it for.';

/** Eligibility, cost or documents: the rows listed, or the answer in words. Unanswered never reads as "none" (R9). */
function answered(answer: Answer | null, none: string, rows: readonly Row[]): ReactNode {
  if (answer === null) return null;
  return answer === 'listed' ? <Rows rows={rows} /> : <p>{answer === 'none' ? none : DEPENDS}</p>;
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

interface GuideSection extends PageSection {
  content: ReactNode;
}

function Overview({ guide }: Readonly<{ guide: ServiceGuide }>) {
  return (
    <>
      {guide.description && <FormattedText text={guide.description.en} />}
      <h3 className={styles['subheading']}>At a glance</h3>
      <Glance guide={guide} />
    </>
  );
}

/** The sections every guide has; an unanswered one has no content. */
function requiredSections(guide: ServiceGuide): GuideSection[] {
  const { answers } = guide.sdg;
  return [
    { id: 'overview', title: 'Overview', icon: faCircleInfo, content: <Overview guide={guide} /> },
    {
      id: 'eligibility',
      title: 'Eligibility',
      icon: faListCheck,
      content: answered(answers.holdsRequirement, 'There are no requirements.', requirementRows(guide)),
    },
    {
      id: 'cost',
      title: 'Cost',
      icon: faDollarSign,
      content: answered(answers.hasCost, 'There is no cost.', costRows(guide)),
    },
    {
      id: 'documents',
      title: 'Documents needed',
      icon: faFileLines,
      content: answered(answers.hasInputType, 'No documents are needed.', documentRows(guide)),
    },
    {
      id: 'access',
      title: 'Ways to access it',
      icon: faRightToBracket,
      content: <Channels channels={guide.hasChannel} />,
    },
  ];
}

/** The sections a service may leave empty (R27). */
function optionalSections(guide: ServiceGuide): GuideSection[] {
  return [
    {
      id: 'results',
      title: 'What you receive',
      icon: faAward,
      content: guide.produces.length > 0 && <Rows rows={outputRows(guide)} />,
    },
    {
      id: 'contact',
      title: 'Contact',
      icon: faPhone,
      content: guide.contactPoint.length > 0 && <Contacts contacts={guide.contactPoint} />,
    },
    {
      id: 'regions',
      title: 'Where it’s available',
      icon: faLocationDot,
      content: guide.spatial.length > 0 && <Labels values={guide.spatial} />,
    },
    {
      id: 'legislation',
      title: 'Legislation',
      icon: faScaleBalanced,
      content: guide.hasLegalResource.length > 0 && <Legislation resources={guide.hasLegalResource} />,
    },
    {
      id: 'events',
      title: 'Life or business events',
      icon: faCalendarDay,
      content: guide.isGroupedBy.length > 0 && <Labels values={guide.isGroupedBy} />,
    },
    {
      id: 'related',
      title: 'Related services',
      icon: faLayerGroup,
      content: guide.relatedService.length > 0 && <RelatedServices services={guide.relatedService} />,
    },
  ];
}

function Breadcrumb({ name }: Readonly<{ name: string }>) {
  return (
    <nav aria-label="Breadcrumb">
      <ol className={styles['breadcrumb']}>
        <li>
          <Link to="/services">Services</Link>
        </li>
        <li aria-current="page">{name}</li>
      </ol>
    </nav>
  );
}

export function Guide({ guide }: Readonly<{ guide: ServiceGuide }>) {
  const name = guide.name.en;
  const above = useMemo(() => <Breadcrumb name={name} />, [name]);
  const action = useMemo(() => <OnlineServiceLink channels={guide.hasChannel} />, [guide.hasChannel]);
  const sections = useMemo(
    () => [...requiredSections(guide), ...optionalSections(guide)].filter(({ content }) => Boolean(content)),
    [guide],
  );
  return (
    <PageLayout title={name} above={above} action={action}>
      <div className={styles['columns']}>
        <div className={styles['aside']}>
          <OnThisPage sections={sections} />
        </div>
        <div className={styles['sections']}>
          {sections.map(({ id, title, content }) => (
            <div key={id} id={id} className={styles['anchor']}>
              <Section title={title}>{content}</Section>
            </div>
          ))}
        </div>
      </div>
    </PageLayout>
  );
}
