import { useQuery } from '@tanstack/react-query';
import { useMatches } from '@tanstack/react-router';

import { textOf } from '../../api/localized';
import { organizationQueryOptions } from '../../api/organizations';
import { serviceQueryOptions, serviceVersionQueryOptions } from '../../api/services';
import { workspaceQueryOptions } from '../../api/workspaces';
import { personQueryOptions } from '../role-history/use-role-history';
import { currentVersion } from '../services/labels';

const FALLBACK_TITLE = 'SDG Console';

/**
 * The name of the one thing a detail page shows. A workspace's, an organization's, a service's and a person's come from
 * the page's own query, which this only watches (`enabled: false`), so they are undefined until the page has loaded them.
 */
function useDetailName(): string | undefined {
  const match = useMatches({ select: (matches) => matches.at(-1) });
  const params: {
    workspaceId?: string;
    organizationId?: string;
    serviceId?: string;
    versionId?: string;
    principalId?: string;
    key?: string;
    clientId?: string;
  } = match?.params ?? {};
  const { workspaceId = '', serviceId = '', versionId = '' } = params;
  const workspace = useQuery({ ...workspaceQueryOptions(workspaceId), enabled: false });
  const organization = useQuery({ ...organizationQueryOptions(params.organizationId ?? ''), enabled: false });
  const service = useQuery({ ...serviceQueryOptions(workspaceId, serviceId), enabled: false });
  const version = useQuery({ ...serviceVersionQueryOptions(workspaceId, serviceId, versionId), enabled: false });
  const person = useQuery({ ...personQueryOptions(params.principalId ?? ''), enabled: false });
  switch (match?.routeId) {
    case '/_app/workspaces/$workspaceId':
      return workspace.data?.name;
    case '/_app/organizations/$organizationId':
      return organization.data && textOf(organization.data.prefLabel);
    case '/_app/w/$workspaceId/services_/$serviceId': {
      const shown = service.data && currentVersion(service.data);
      return shown ? textOf(shown.content.name) : undefined;
    }
    case '/_app/w/$workspaceId/services_/$serviceId_/versions/$versionId':
      return version.data && textOf(version.data.content.name);
    case '/_app/people/$principalId':
      return person.data?.displayName;
    case '/_app/settings/feature-flags/$key':
      return params.key;
    case '/_app/settings/service-accounts/$clientId':
      return params.clientId;
    default:
      return undefined;
  }
}

/** The page's name, for the breadcrumb's last crumb and the `h1`: its detail's name, or `staticData.title`. */
export function usePageTitle(): string {
  const title = useMatches({ select: (matches) => matches.at(-1)?.staticData.title });
  return useDetailName() ?? title ?? FALLBACK_TITLE;
}
