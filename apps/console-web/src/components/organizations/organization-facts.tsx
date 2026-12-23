import { FormattedText } from '@repo/design-system/components/formatted-text';
import { Link as ExternalLink } from '@repo/design-system/components/link';
import { type ReactNode, useMemo } from 'react';

import { textOf } from '../../api/localized';
import type { Organization } from '../../api/organizations';
import { dateTime } from '../feature-flags/labels';
import { Link } from '../link';

import styles from '../platform/platform.module.css';

function Fact({ term, children }: Readonly<{ term: string; children: ReactNode }>) {
  return (
    <>
      <dt>{term}</dt>
      <dd>{children ?? '—'}</dd>
    </>
  );
}

const webLink = (url: string | null) => url && <ExternalLink href={url}>{url}</ExternalLink>;

function ParentLink({ parent }: Readonly<{ parent: NonNullable<Organization['subOrganizationOf']> }>) {
  const params = useMemo(() => ({ organizationId: parent.id }), [parent.id]);
  return (
    <Link to="/organizations/$organizationId" params={params}>
      {textOf(parent.prefLabel)}
    </Link>
  );
}

/** Everything recorded about an organization, a dash for what isn't. */
export function OrganizationFacts({ organization }: Readonly<{ organization: Organization }>) {
  const { altLabel, classification, spatial, subOrganizationOf, description, homepage, contactPoint, sdg } =
    organization;
  return (
    <dl className={styles.facts}>
      <Fact term="Other names">
        {altLabel.length > 0 ? altLabel.map(textOf).map((name) => <div key={name}>{name}</div>) : null}
      </Fact>
      <Fact term="Type">{classification && textOf(classification.prefLabel)}</Fact>
      <Fact term="Region">{textOf(spatial.prefLabel)}</Fact>
      <Fact term="Part of">{subOrganizationOf && <ParentLink parent={subOrganizationOf} />}</Fact>
      <Fact term="Description">{description && <FormattedText text={textOf(description)} />}</Fact>
      <Fact term="Home page">{webLink(homepage)}</Fact>
      <Fact term="Phone">{contactPoint.telephone}</Fact>
      <Fact term="Email">{contactPoint.email}</Fact>
      <Fact term="Contact page">{webLink(contactPoint.contactPage)}</Fact>
      <Fact term="Last updated">
        <time dateTime={sdg.updatedAt}>{dateTime.format(new Date(sdg.updatedAt))}</time>
      </Fact>
    </dl>
  );
}
