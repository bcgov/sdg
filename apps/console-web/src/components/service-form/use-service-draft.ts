import { type Dispatch, type SetStateAction, useCallback, useMemo, useRef, useState } from 'react';

import { ApiError, apiErrorKind } from '../../api/http';
import type { ConsoleService, ServiceVersion } from '../../api/services';
import { refOf } from '../services/service-commands';
import { checkValues, type FormErrors, refusedFields } from './form-errors';
import { fingerprint, type FormValues, valuesOf } from './form-values';
import { type SaveFailure, saveFailure } from './save-failure';
import { useSave } from './use-save';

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
  // Null when a save got no answer: what the draft holds is then unknown, so anything may differ from it.
  const [savedAs, setSavedAs] = useState<string | null>(() => fingerprint(values));
  const hasChanges = useMemo(() => fingerprint(values) !== savedAs, [values, savedAs]);
  const markSaved = useCallback((sent: FormValues, next: ServiceVersion) => {
    setVersion(next);
    setSavedAs(fingerprint(sent));
  }, []);
  const markUnknown = useCallback(() => setSavedAs(null), []);
  return { version, values, setValues, hasChanges, markSaved, markUnknown };
}

type SetState<T> = Dispatch<SetStateAction<T>>;

/** Changes the values, clearing the errors that corrects and the word that they are saved. */
function useChange(setValues: SetState<FormValues>, setOutcome: SetState<Outcome>) {
  return useCallback(
    (update: (current: FormValues) => FormValues, isCorrected: (id: string) => boolean) => {
      setValues(update);
      setOutcome((current) => {
        const errors = Object.entries(current.errors);
        const kept = errors.filter(([id]) => !isCorrected(id));
        if (kept.length === errors.length && current.saved === null) return current;
        return { ...current, errors: Object.fromEntries(kept), saved: null };
      });
    },
    [setOutcome, setValues],
  );
}

/** The form's values, and saving them as a whole against the version and revision they were read at (R34). */
export function useServiceDraft({ service, draft, nameOf, onRefused }: DraftOptions) {
  const { version, values, setValues, hasChanges, markSaved, markUnknown } = useValues(draft);
  const [outcome, setOutcome] = useState(NOTHING);
  const change = useChange(setValues, setOutcome);
  const { mutate, isPending } = useSave(service);
  const isSaving = useRef(false);

  const send = useCallback(() => {
    isSaving.current = true;
    mutate(
      { at: refOf(version), values },
      {
        onSuccess: ({ open }) => {
          const next = open ?? version;
          markSaved(values, next);
          setOutcome({ ...NOTHING, saved: next });
        },
        onError: (error) => {
          const refusal = refusalOf(error, values, nameOf);
          setOutcome(refusal);
          if (hasErrors(refusal)) onRefused();
          if (apiErrorKind(error) === 'unavailable') markUnknown();
        },
        onSettled: () => {
          isSaving.current = false;
        },
      },
    );
  }, [markSaved, markUnknown, mutate, nameOf, onRefused, values, version]);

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
