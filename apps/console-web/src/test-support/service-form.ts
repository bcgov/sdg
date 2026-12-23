import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { ServiceContent } from '../api/service-content';
import type { ConsoleService } from '../api/services';
import { organization } from './fake-organizations';
import { HOUSING } from './fake-workspaces';
import { renderAt } from './render';
import { emptyContent, readyContent, service, version } from './service-fixtures';
import { housingServices, SERVICES_API, servicesPath } from './workspace-pages';

export const ID = 'svc-rent';
export const AT = `${servicesPath}/${ID}`;
export const DRAFT_API = `${SERVICES_API}/${ID}/draft`;

export const draftOf = (content: ServiceContent, revision = 4) =>
  service(ID, HOUSING.id, { open: version('v-2', content, { revision }) });

export async function openForm(
  content: ServiceContent = emptyContent('Rent grants'),
  { others = [], hash = '' }: { others?: ConsoleService[]; hash?: string } = {},
) {
  const user = userEvent.setup();
  const api = housingServices('editor', [draftOf(content), ...others]);
  api.organizations = [
    organization('org-housing', 'BC Housing', {
      classification: { id: 'crown-corporation', prefLabel: { en: 'Crown corporation' } },
    }),
    organization('org-health', 'Ministry of Health'),
  ];
  const { router, queryClient } = renderAt(`${AT}/edit${hash}`);
  await screen.findByRole('button', { name: 'Save draft' });
  const saves = () => api.callsTo('PUT', DRAFT_API).map(({ body }) => body);
  return { user, api, router, queryClient, saves };
}
export type User = ReturnType<typeof userEvent.setup>;

export const section = (name: string) => screen.getByRole('region', { name });
export const inSection = (name: string) => within(section(name));
export const save = (user: User) => user.click(screen.getByRole('button', { name: 'Save draft' }));
export const nameField = () => inSection('Name').getByRole('textbox');
export const savedNote = () => screen.findByText(/^Saved at/);

export const withLaws = (...names: string[]) => ({
  ...emptyContent('Rent grants'),
  hasLegalResource: names.map((en) => ({ name: { en }, url: null })),
});
export const live = (id: string, name: string) =>
  service(id, 'another-workspace', { published: version(`${id}-1`, readyContent(name), { state: 'published' }) });
export const channel = (accessURL: string) => ({
  type: { id: 'online', prefLabel: { en: 'Online' } },
  description: null,
  openingHours: null,
  sdg: { accessURL },
});
