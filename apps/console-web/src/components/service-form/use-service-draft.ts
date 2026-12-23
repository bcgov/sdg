import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useRef, useState } from 'react';

import { ApiError } from '../../api/http';
import type { ServiceContentInput } from '../../api/service-content';
import { type ConsoleService, saveDraft, type ServiceVersion, type VersionRef } from '../../api/services';
import { currentUserQueryKey, currentUserQueryOptions } from '../../auth/use-current-user';
import { refOf } from '../services/service-commands';
import { refreshServices } from '../services/use-services';
import { checkValues, type FormErrors, refusedFields } from './form-errors';
import { fingerprint, type FormValues, toContent, valuesOf } from './form-values';
import { type SaveFailure, saveFailure } from './save-failure';

/**
 * A save that went through after the session ended means someone signed in again in another tab, which this page finds
 * out by asking, before nothing unsaved holds it here any more.
 */
async function noticeSignIn(queryClient: QueryClient): Promise<void> {
  if (queryClient.getQueryData(currentUserQueryKey) !== null) return;
  try {
    await queryClient.fetchQuery({ ...currentUserQueryOptions, staleTime: 0 });
  } catch (error) {
    console.error('console-web: could not load the current user after a save', error);
  }
}

function useSave(workspaceId: string, serviceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ at, content }: { at: VersionRef; content: ServiceContentInput }) => {
      const service = await saveDraft(workspaceId, serviceId, at, content);
      await noticeSignIn(queryClient);
      return service;
    },
    onSuccess: (service) => refreshServices(queryClient, workspaceId, service),
  });
}

/** What the last save left on the page. */
interface Outcome {
  readonly errors: FormErrors;
  readonly failure: SaveFailure | null;
  /** The version just saved, until something changes again. */
  readonly saved: ServiceVersion | null;
}
const NOTHING: Outcome = { errors: {}, failure: null, saved: null };

interface DraftOptions {
  readonly service: Pick<ConsoleService, 'id' | 'workspaceId'>;
  /** The draft as it was when the form opened. A later read never replaces what is typed, or the revision sent. */
  readonly draft: ServiceVersion;
  readonly nameOf: (id: string) => string | undefined;
  /** A save was refused for its content, which the errors now name. */
  readonly onRefused: () => void;
}

/** A refused save: its errors by field, and whatever no field shows. */
function refusalOf(error: unknown, values: FormValues, nameOf: DraftOptions['nameOf']): Outcome {
  const reasons = error instanceof ApiError && error.kind === 'invalid' ? error.reasons : [];
  const { errors, rest } = refusedFields(reasons, { values, nameOf });
  const isAllShown = reasons.length > 0 && rest.length === 0;
  return { errors, failure: isAllShown ? null : saveFailure(error, rest), saved: null };
}

const hasErrors = ({ errors }: Outcome) => Object.keys(errors).length > 0;

/** The values as typed, and whether saving them would change the draft. */
function useValues(draft: ServiceVersion) {
  const [version, setVersion] = useState(draft);
  const [values, setValues] = useState(() => valuesOf(draft.content));
  const [savedAs, setSavedAs] = useState(() => fingerprint(values));
  const hasChanges = useMemo(() => fingerprint(values) !== savedAs, [values, savedAs]);
  const markSaved = useCallback((sent: FormValues, next: ServiceVersion) => {
    setVersion(next);
    setSavedAs(fingerprint(sent));
  }, []);
  return { version, values, setValues, hasChanges, markSaved };
}

/** The form's values, and saving them as a whole against the version and revision they were read at (R34). */
export function useServiceDraft({ service, draft, nameOf, onRefused }: DraftOptions) {
  const { version, values, setValues, hasChanges, markSaved } = useValues(draft);
  const [outcome, setOutcome] = useState(NOTHING);
  const { mutate, isPending } = useSave(service.workspaceId, service.id);
  const isSaving = useRef(false);

  const change = useCallback(
    (update: (current: FormValues) => FormValues, isCorrected: (id: string) => boolean) => {
      setValues(update);
      setOutcome((current) => {
        const errors = Object.entries(current.errors);
        const kept = errors.filter(([id]) => !isCorrected(id));
        if (kept.length === errors.length && current.saved === null) return current;
        return { ...current, errors: Object.fromEntries(kept), saved: null };
      });
    },
    [setValues],
  );

  const send = useCallback(() => {
    isSaving.current = true;
    const input = { at: refOf(version), content: toContent(values) };
    mutate(input, {
      onSuccess: ({ open }) => {
        const next = open ?? version;
        markSaved(values, next);
        setOutcome({ ...NOTHING, saved: next });
      },
      onError: (error) => {
        const refusal = refusalOf(error, values, nameOf);
        setOutcome(refusal);
        if (hasErrors(refusal)) onRefused();
      },
      onSettled: () => {
        isSaving.current = false;
      },
    });
  }, [markSaved, mutate, nameOf, onRefused, values, version]);

  const save = useCallback(() => {
    // A second press can come before the button shows the first; both would name the same revision.
    if (isSaving.current) return;
    const checked: Outcome = { ...NOTHING, errors: checkValues(values) };
    // Sending an unchanged draft would only put another name on it.
    setOutcome(hasErrors(checked) || hasChanges ? checked : { ...NOTHING, saved: version });
    if (hasErrors(checked)) onRefused();
    else if (hasChanges) send();
  }, [hasChanges, onRefused, send, values, version]);

  const dismiss = useCallback(() => setOutcome((current) => ({ ...current, failure: null })), []);
  return { ...outcome, version, values, hasChanges, isPending, change, save, dismiss };
}
