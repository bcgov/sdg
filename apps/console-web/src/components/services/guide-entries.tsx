import { FormattedText } from '@repo/design-system/components/formatted-text';
import { Link as ExternalLink } from '@repo/design-system/components/link';
import type { ReactNode } from 'react';

import { type Coded, type LocalizedText, textOf } from '../../api/localized';
import type {
  RelatedService,
  ServiceChannel,
  ServiceContact,
  ServiceContent,
  ServiceLegalResource,
  ServiceOrganization,
} from '../../api/service-content';
import { costText } from './labels';

import platformStyles from '../platform/platform.module.css';
import styles from './services.module.css';

const longText = (text: LocalizedText | null) => text && <FormattedText text={textOf(text)} />;
const webLink = (url: string | null) => url && <ExternalLink href={url}>{url}</ExternalLink>;
const hours = (text: LocalizedText | null) => text && <FormattedText text={`Hours: ${textOf(text)}`} />;

/** A section's rows, one below another. They are read only and have no ids, so their place is their key. */
export function Entries({ items }: Readonly<{ items: readonly ReactNode[] }>) {
  return (
    <ul className={styles.entries}>
      {items.map((item, index) => (
        // oxlint-disable-next-line react/no-array-index-key -- nothing reorders the rows
        <li key={index} className={styles.entry}>
          {item}
        </li>
      ))}
    </ul>
  );
}

/** Names and labels, one a line. */
export const labels = (values: readonly Coded[]) => values.map(({ prefLabel }) => textOf(prefLabel));

export const organizations = (values: readonly ServiceOrganization[]) =>
  values.map(({ id, prefLabel, retired }) => (
    <span key={id} className={styles.entryName}>
      {textOf(prefLabel)}
      {retired && <span className={platformStyles.badge}>Retired</span>}
    </span>
  ));

export const requirements = ({ holdsRequirement }: ServiceContent) =>
  holdsRequirement.map(({ type, description }) => (
    <>
      <strong>{textOf(type.prefLabel)}</strong>
      {longText(description)}
    </>
  ));

export const costs = ({ hasCost }: ServiceContent) =>
  hasCost.map(({ hasValue, description }) => (
    <>
      {hasValue !== null && <strong>{costText(hasValue)}</strong>}
      {longText(description)}
    </>
  ));

export const documents = ({ hasInputType }: ServiceContent) =>
  hasInputType.map(({ type, sdg, description }) => {
    const name = type?.prefLabel ?? sdg.customName;
    return (
      <>
        {name && <strong>{textOf(name)}</strong>}
        {longText(description)}
      </>
    );
  });

export const channels = (values: readonly ServiceChannel[]) =>
  values.map(({ type, description, openingHours, sdg }) => (
    <>
      <strong>{textOf(type.prefLabel)}</strong>
      {webLink(sdg.accessURL)}
      {longText(description)}
      {hours(openingHours)}
    </>
  ));

export const outputs = ({ produces }: ServiceContent) =>
  produces.map(({ type, name, description }) => (
    <>
      <strong>{textOf(name)}</strong>
      <span>{textOf(type.prefLabel)}</span>
      {longText(description)}
    </>
  ));

export const contacts = (values: readonly ServiceContact[]) =>
  values.map(({ hasTelephone, hasEmail, contactPage, openingHours, sdg }) => (
    <>
      {sdg.purpose && <strong>{textOf(sdg.purpose)}</strong>}
      {hasTelephone && <span>{hasTelephone}</span>}
      {hasEmail && <span>{hasEmail}</span>}
      {webLink(contactPage)}
      {hours(openingHours)}
    </>
  ));

export const legislation = (values: readonly ServiceLegalResource[]) =>
  values.map(({ name, url }) => <>{url ? <ExternalLink href={url}>{textOf(name)}</ExternalLink> : textOf(name)}</>);

export const relatedServices = (values: readonly RelatedService[]) =>
  values.map(({ name, available }) => (available ? textOf(name) : `${textOf(name)} (not published)`));
