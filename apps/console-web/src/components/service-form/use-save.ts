import { type QueryClient, useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef } from 'react';

import { ApiError, apiErrorKind } from '../../api/http';
import { type ConsoleService, fetchService, saveDraft, type VersionRef } from '../../api/services';
import { currentUserQueryKey, currentUserQueryOptions } from '../../auth/use-current-user';
import { refOf } from '../services/service-commands';
import { refreshServices } from '../services/use-services';
import { fingerprint, type FormValues, toContent, valuesOf } from './form-values';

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

interface Save {
  readonly at: VersionRef;
  readonly values: FormValues;
}

/**
 * Saves the draft. A save that got no answer may still have been made, and then the next one is refused as if someone
 * else had changed the draft. When the draft holds exactly what such a save (`unanswered`) sent, nobody else's text is
 * at stake, so this saves again over it.
 */
async function saveOverOwn(
  { workspaceId, id }: Pick<ConsoleService, 'id' | 'workspaceId'>,
  { at, values }: Save,
  unanswered: ReadonlySet<string>,
): Promise<ConsoleService> {
  const content = toContent(values);
  try {
    return await saveDraft(workspaceId, id, at, content);
  } catch (error) {
    const isChanged = error instanceof ApiError && error.reason === 'draft-changed';
    if (!isChanged || unanswered.size === 0) throw error;
    const { open } = await fetchService(workspaceId, id);
    const isOwn = open?.id === at.versionId && unanswered.has(fingerprint(valuesOf(open.content)));
    if (!isOwn) throw error;
    return saveDraft(workspaceId, id, refOf(open), content);
  }
}

export function useSave(service: Pick<ConsoleService, 'id' | 'workspaceId'>) {
  const queryClient = useQueryClient();
  /** What each save without an answer sent, since the last one that had one. */
  const unanswered = useRef(new Set<string>());
  return useMutation({
    mutationFn: async (save: Save) => {
      const saved = await saveOverOwn(service, save, unanswered.current);
      await noticeSignIn(queryClient);
      return saved;
    },
    onSuccess: (saved) => {
      unanswered.current.clear();
      refreshServices(queryClient, service.workspaceId, saved);
    },
    onError: (error, { values }) => {
      if (apiErrorKind(error) === 'unavailable') unanswered.current.add(fingerprint(values));
    },
  });
}
