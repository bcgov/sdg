import { ApiError, apiErrorKind } from '../../api/http';
import { textOf, toLocalized } from '../../api/localized';
import type { NewOrganization, Organization } from '../../api/organizations';
import { changeFailure } from '../platform/labels';
import type { Notice } from '../service-clients/notice';

/** The form's fields, each a string and '' for none; `altLabel` holds one name per line. */
export interface OrganizationValues {
  readonly prefLabel: string;
  readonly altLabel: string;
  readonly classification: string;
  readonly spatial: string;
  readonly subOrganizationOf: string;
  readonly description: string;
  readonly homepage: string;
  readonly telephone: string;
  readonly email: string;
  readonly contactPage: string;
}

export type OrganizationField = keyof OrganizationValues;
export type OrganizationErrors = Partial<Record<OrganizationField, string>>;

/** The property each field is in a request, which core-api's 400 messages start with. */
const FIELD_PATHS: readonly (readonly [OrganizationField, string])[] = [
  ['prefLabel', 'prefLabel'],
  ['altLabel', 'altLabel'],
  ['classification', 'classification'],
  ['spatial', 'spatial'],
  ['subOrganizationOf', 'subOrganizationOf'],
  ['description', 'description'],
  ['homepage', 'homepage'],
  ['telephone', 'contactPoint.telephone'],
  ['email', 'contactPoint.email'],
  ['contactPage', 'contactPoint.contactPage'],
];

export function valuesOf(organization?: Organization): OrganizationValues {
  return {
    prefLabel: organization ? textOf(organization.prefLabel) : '',
    altLabel: organization?.altLabel.map(textOf).join('\n') ?? '',
    classification: organization?.classification?.id ?? '',
    spatial: organization?.spatial.id ?? '',
    subOrganizationOf: organization?.subOrganizationOf?.id ?? '',
    description: organization?.description ? textOf(organization.description) : '',
    homepage: organization?.homepage ?? '',
    telephone: organization?.contactPoint.telephone ?? '',
    email: organization?.contactPoint.email ?? '',
    contactPage: organization?.contactPoint.contactPage ?? '',
  };
}

const orNull = (value: string): string | null => value.trim() || null;

export function toRequest(values: OrganizationValues): NewOrganization {
  return {
    prefLabel: { en: values.prefLabel.trim() },
    altLabel: values.altLabel
      .split('\n')
      .map(toLocalized)
      .filter((name) => name !== null),
    classification: orNull(values.classification),
    spatial: values.spatial,
    subOrganizationOf: orNull(values.subOrganizationOf),
    description: toLocalized(values.description),
    homepage: orNull(values.homepage),
    contactPoint: {
      telephone: orNull(values.telephone),
      email: orNull(values.email),
      contactPage: orNull(values.contactPage),
    },
  };
}

/**
 * What an edit changed. Only that is sent, because core-api refuses a retired parent, type or region as a new choice
 * even though the organization may already have one.
 */
export function changesTo(organization: Organization, values: OrganizationValues): Partial<NewOrganization> {
  const before = new Map<string, unknown>(Object.entries(toRequest(valuesOf(organization))));
  const changed = Object.entries(toRequest(values)).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(before.get(key)),
  );
  return Object.fromEntries(changed);
}

export function missingFields({ prefLabel, spatial }: OrganizationValues): OrganizationErrors {
  return {
    ...(prefLabel.trim() === '' ? { prefLabel: 'Enter a name.' } : {}),
    ...(spatial === '' ? { spatial: 'Choose a region.' } : {}),
  };
}

/** The notice for a change that failed as a whole, or null when the app has already left the page. */
export function organizationFailure(error: unknown, name: string, retry: () => void): Notice | null {
  if (apiErrorKind(error) === 'not-found') {
    return {
      variant: 'warning',
      title: `${name} no longer exists`,
      description: 'Go back to the list of organizations.',
    };
  }
  return changeFailure(error, name, retry);
}

/** A 400's messages: `path: message` beside its field, anything else for the whole form. */
function invalidFields(reasons: readonly string[], name: string) {
  const errors: OrganizationErrors = {};
  const rest: string[] = [];
  for (const reason of reasons) {
    const [, path = '', message = ''] = /^([\w.]+): (.+)$/s.exec(reason) ?? [];
    const field = FIELD_PATHS.find(([, prefix]) => path === prefix || path.startsWith(`${prefix}.`))?.[0];
    if (field) errors[field] ??= message;
    else rest.push(reason);
  }
  const notice: Notice | null =
    rest.length > 0 || reasons.length === 0
      ? { variant: 'danger', title: `${name} was not saved`, description: rest.join(' ') }
      : null;
  return { errors, notice };
}

/** Where a refused or failed save shows: beside the fields it names, or as the form's notice. */
export function saveFailure(
  error: unknown,
  name: string,
  retry: () => void,
): { errors: OrganizationErrors; notice: Notice | null } {
  const { reasons = [], fields } = error instanceof ApiError ? error : {};
  // A refusal of one field repeats that field's message as its own.
  if (fields)
    return invalidFields(
      Object.entries(fields).map(([path, message]) => `${path}: ${message}`),
      name,
    );
  if (apiErrorKind(error) === 'invalid') return invalidFields(reasons, name);
  return { errors: {}, notice: organizationFailure(error, name, retry) };
}
