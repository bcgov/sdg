import { useMutation, useQueryClient } from '@tanstack/react-query';
import { type SyntheticEvent, useCallback, useEffect, useRef, useState } from 'react';

import { createOrganization, editOrganization, type Organization } from '../../api/organizations';
import type { Notice } from '../service-clients/notice';
import {
  changesTo,
  missingFields,
  type OrganizationErrors,
  type OrganizationField,
  type OrganizationValues,
  saveFailure,
  toRequest,
  valuesOf,
} from './organization-values';
import { refreshOrganizations } from './use-organizations';

const FIRST_INVALID = 'input[aria-invalid="true"], textarea[aria-invalid="true"], [data-invalid="true"] button';

/** Goes to the first field to correct once a refused submit has marked it: it may be scrolled out of sight. */
function useFocusFirstInvalid() {
  const fields = useRef<HTMLDivElement>(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals > 0) fields.current?.querySelector<HTMLElement>(FIRST_INVALID)?.focus();
  }, [refusals]);
  const refused = useCallback(() => setRefusals((count) => count + 1), []);
  return { fields, refused };
}

/** Adds the organization, or sends an edit's changes, if there are any: core-api refuses an empty edit. */
async function send(saved: Organization | undefined, input: OrganizationValues): Promise<Organization> {
  if (!saved) return createOrganization(toRequest(input));
  const changes = changesTo(saved, input);
  return Object.keys(changes).length === 0 ? saved : editOrganization(saved.id, changes);
}

/**
 * The form's state for a new organization, or for `organization` as it was when the form opened. What was typed stays
 * until core-api confirms the change.
 */
export function useOrganizationForm(organization: Organization | undefined, onSaved: (saved: Organization) => void) {
  const [saved] = useState(organization);
  const [values, setValues] = useState<OrganizationValues>(() => valuesOf(saved));
  const [errors, setErrors] = useState<OrganizationErrors>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const { fields, refused } = useFocusFirstInvalid();
  const queryClient = useQueryClient();
  const { mutate, isPending } = useMutation({
    mutationFn: (input: OrganizationValues) => send(saved, input),
  });
  const save = useCallback(
    (input: OrganizationValues) => {
      const attempt = () =>
        mutate(input, {
          onSuccess: (changed) => {
            refreshOrganizations(queryClient, changed);
            onSaved(changed);
          },
          onError: (error) => {
            const failure = saveFailure(error, input.prefLabel.trim(), attempt);
            setErrors(failure.errors);
            setNotice(failure.notice);
            refused();
          },
        });
      attempt();
    },
    [mutate, onSaved, queryClient, refused],
  );
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      const missing = missingFields(values);
      setErrors(missing);
      setNotice(null);
      if (Object.keys(missing).length === 0) save(values);
      else refused();
    },
    [refused, save, values],
  );
  const change = useCallback((field: OrganizationField, value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors(({ [field]: _cleared, ...kept }) => kept);
  }, []);
  const dismiss = useCallback(() => setNotice(null), []);
  return { fields, values, errors, notice, isPending, submit, change, dismiss };
}
