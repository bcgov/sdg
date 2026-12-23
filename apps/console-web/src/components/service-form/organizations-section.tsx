import { Select } from '@repo/design-system/components/select';
import { memo, useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import { textOf } from '../../api/localized';
import type { ServiceOrganization } from '../../api/service-content';
import type { OrganizationChoices } from '../organizations/use-organizations';
import { useForm } from './form-context';
import { headingId, Section } from './section';

interface Group {
  readonly id: string;
  readonly header: string;
  readonly items: { readonly id: string; readonly label: string }[];
}

/**
 * The organizations to choose from, by type in the B.C. list's order, those without one last. A retired one is there
 * only while the saved draft names it, and says so (R5).
 */
export function groupOrganizations(
  { lists, organizations }: OrganizationChoices,
  saved: readonly ServiceOrganization[],
): Group[] {
  const current = new Set(organizations.map(({ id }) => id));
  const retired = saved
    .filter(({ id }) => !current.has(id))
    .map(({ id, prefLabel }) => ({ id, label: `${textOf(prefLabel)} (retired)` }));
  const itemsOf = (type: string | undefined) =>
    organizations
      .filter(({ classification }) => classification?.id === type)
      .map(({ id, prefLabel }) => ({ id, label: textOf(prefLabel) }));
  return [
    ...lists.organizationTypes.map(({ id, prefLabel }) => ({ id, header: textOf(prefLabel), items: itemsOf(id) })),
    { id: 'no-type', header: 'Other', items: itemsOf(undefined) },
    { id: 'retired', header: 'Retired', items: retired },
  ].filter(({ items }) => items.length > 0);
}

interface OrganizationSelectProps {
  sections: Group[];
  value: string[];
  onChange: (keys: Key[]) => void;
}

/** Apart from the rest of the form, so typing elsewhere doesn't build its long list again. */
const OrganizationSelect = memo(function OrganizationSelect({ sections, value, onChange }: OrganizationSelectProps) {
  return (
    <Select
      size="small"
      aria-labelledby={headingId('hasCompetentAuthority')}
      selectionMode="multiple"
      placeholder="Choose organizations"
      sections={sections}
      value={value}
      onChange={onChange}
    />
  );
});

export function OrganizationsSection() {
  const { values, choices, saved, edits } = useForm();
  const { hasCompetentAuthority: chosen } = values;
  const sections = useMemo(
    () => groupOrganizations(choices, saved.hasCompetentAuthority),
    [choices, saved.hasCompetentAuthority],
  );
  const value = useMemo(() => [...chosen], [chosen]);
  const change = useCallback(
    (keys: Key[]) => edits.set('hasCompetentAuthority', { hasCompetentAuthority: keys.map(String) }),
    [edits],
  );
  return (
    <Section id="hasCompetentAuthority" hint="Who runs the service. Choose one or more.">
      <OrganizationSelect sections={sections} value={value} onChange={change} />
    </Section>
  );
}
