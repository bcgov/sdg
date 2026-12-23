import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { fakePlatformWorkspaces } from '../../test-support/fake-platform-workspaces';
import { HOUSING, workspaceRead } from '../../test-support/fake-workspaces';
import { renderAt } from '../../test-support/render';

describe('a platform workspace’s Activity (R28)', () => {
  it('names the sync job as the maker of a repair, as the role history does, and the admin of a rename', async () => {
    const api = fakePlatformWorkspaces({ workspaces: [workspaceRead(HOUSING)] });
    api.record(HOUSING.id, 'renamed', 'Housing', HOUSING.name);
    api.record(HOUSING.id, 'sync-repaired', null, `workspace:${HOUSING.id}#platform@platform:sdg`);
    renderAt(`/workspaces/${HOUSING.id}?tab=activity`);
    const table = await screen.findByRole('grid', { name: 'Activity' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(3));
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(/Access records repaired by the sync job.*System \(sync job\)/),
      expect.stringMatching(/Renamed from Housing to Housing Supports.*Ada Lovelace/),
    ]);
  });
});
