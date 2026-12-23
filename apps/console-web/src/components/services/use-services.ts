import { keepPreviousData, type QueryClient, useQuery } from '@tanstack/react-query';

import {
  type ConsoleService,
  fetchServiceHistory,
  listServices,
  serviceKeys,
  type ServiceHistoryQuery,
  type ServiceListQuery,
} from '../../api/services';

export function useServiceList(workspaceId: string, query: ServiceListQuery) {
  return useQuery({
    queryKey: serviceKeys.list(workspaceId, query),
    queryFn: () => listServices(workspaceId, query),
    placeholderData: keepPreviousData,
  });
}

export function useServiceHistory(workspaceId: string, serviceId: string, query: ServiceHistoryQuery) {
  return useQuery({
    queryKey: serviceKeys.history(workspaceId, serviceId, query),
    queryFn: () => fetchServiceHistory(workspaceId, serviceId, query),
    placeholderData: keepPreviousData,
  });
}

/** After a change: the page takes core-api's answer, if there is one, and everything read about services refetches. */
export function refreshServices(queryClient: QueryClient, workspaceId: string, changed?: ConsoleService): void {
  if (changed) queryClient.setQueryData(serviceKeys.detail(workspaceId, changed.id), changed);
  void queryClient.invalidateQueries({ queryKey: serviceKeys.all(workspaceId) });
}
