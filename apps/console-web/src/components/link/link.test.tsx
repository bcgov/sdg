import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import { HOUSING } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';
import { emptyContent, service, version } from '../../test-support/service-fixtures';
import { housingServices, servicesPath } from '../../test-support/workspace-pages';

it('Should keep a button’s look on a link to the page above this one, which is not the current page', async () => {
  const open = version('v-2', emptyContent('Rent grants'));
  housingServices('editor', [service('svc-rent', HOUSING.id, { open })]);
  renderAt(`${servicesPath}/svc-rent/edit`);
  const link = await screen.findByRole('link', { name: 'Back to the service' });
  expect(link).toHaveClass('bcds-react-aria-Button', 'secondary', 'small');
  expect(link).not.toHaveAttribute('aria-current');
});
