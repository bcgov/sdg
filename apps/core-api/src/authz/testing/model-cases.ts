import type { TupleKey } from '../openfga.client.js';

/**
 * The model's derived relations as one case table, run against the fake client
 * (`fake-authz.client.test.ts`) and a real OpenFGA (`test/openfga/workspace-model.openfga.test.ts`), so the two can't
 * drift silently. `model.fga.yaml` checks the same rules with `fga model test`.
 */
export interface ModelCase {
  name: string;
  user: string;
  object: string;
  /** Each relation checked, and whether it holds. */
  expect: Readonly<Record<string, boolean>>;
}

type Ids = Record<
  | 'platformAdmin'
  | 'staff'
  | 'admin'
  | 'editor'
  | 'viewer'
  | 'archivedAdmin'
  | 'archivedViewer'
  | 'open'
  | 'other'
  | 'archived',
  string
>;

export interface ModelFixture {
  /** The tuples the cases assume, as core-api writes them. */
  tuples: TupleKey[];
  cases: ModelCase[];
}

const user = (id: string): string => `user:${id}`;
const tuple = (who: string, relation: string, object: string): TupleKey => ({ user: who, relation, object });

/** The people and objects of the cases, suffixed so a shared store never mixes runs. */
export function modelFixture(suffix: string): ModelFixture {
  const ids: Ids = {
    platformAdmin: `platform-admin-${suffix}`,
    staff: `staff-${suffix}`,
    admin: `admin-${suffix}`,
    editor: `editor-${suffix}`,
    viewer: `viewer-${suffix}`,
    archivedAdmin: `archived-admin-${suffix}`,
    archivedViewer: `archived-viewer-${suffix}`,
    open: `workspace:open-${suffix}`,
    other: `workspace:other-${suffix}`,
    archived: `workspace:archived-${suffix}`,
  };
  const tuples: TupleKey[] = [
    tuple(user(ids.platformAdmin), 'admin', 'console:sdg'),
    tuple(user(ids.staff), 'staff', 'console:sdg'),
    // Creating a workspace writes its platform link; archiving writes archived for every user.
    ...[ids.open, ids.other, ids.archived].map((ws) => tuple('console:sdg', 'platform', ws)),
    tuple(user(ids.admin), 'admin', ids.open),
    tuple(user(ids.editor), 'editor', ids.open),
    tuple(user(ids.viewer), 'viewer', ids.open),
    tuple(user(ids.archivedAdmin), 'admin', ids.archived),
    tuple(user(ids.archivedViewer), 'viewer', ids.archived),
    tuple('user:*', 'archived', ids.archived),
  ];
  return { tuples, cases: modelCases(ids) };
}

const none = {
  admin: false,
  editor: false,
  viewer: false,
  can_view: false,
  can_edit: false,
  can_manage: false,
  can_view_archived: false,
};

function modelCases(ids: Ids): ModelCase[] {
  return [
    {
      name: 'staff can enter the console but not access it',
      user: user(ids.staff),
      object: 'console:sdg',
      expect: { staff: true, admin: false, can_enter: true, can_access: false },
    },
    {
      name: 'a console admin can enter and access the console',
      user: user(ids.platformAdmin),
      object: 'console:sdg',
      expect: { staff: false, admin: true, can_enter: true, can_access: true },
    },
    {
      name: 'a console admin with no tuple on a workspace is its admin (AE5)',
      user: user(ids.platformAdmin),
      object: ids.open,
      expect: {
        admin: true,
        editor: true,
        viewer: true,
        can_view: true,
        can_edit: true,
        can_manage: true,
        can_view_archived: true,
      },
    },
    {
      name: 'a viewer can view and not edit or manage',
      user: user(ids.viewer),
      object: ids.open,
      expect: { ...none, viewer: true, can_view: true },
    },
    {
      name: 'an editor can view and edit, and not manage',
      user: user(ids.editor),
      object: ids.open,
      expect: { ...none, editor: true, viewer: true, can_view: true, can_edit: true },
    },
    {
      name: 'a workspace admin can view, edit and manage, and not view archived',
      user: user(ids.admin),
      object: ids.open,
      expect: {
        admin: true,
        editor: true,
        viewer: true,
        can_view: true,
        can_edit: true,
        can_manage: true,
        can_view_archived: false,
      },
    },
    {
      name: 'an admin of one workspace has nothing on another',
      user: user(ids.admin),
      object: ids.other,
      expect: none,
    },
    { name: 'staff with no role has nothing on a workspace', user: user(ids.staff), object: ids.open, expect: none },
    {
      name: 'an archived workspace’s viewer can’t view it (AE4)',
      user: user(ids.archivedViewer),
      object: ids.archived,
      expect: { ...none, viewer: true },
    },
    {
      name: 'an archived workspace’s admin can’t view, edit or manage it (AE4)',
      user: user(ids.archivedAdmin),
      object: ids.archived,
      expect: { ...none, admin: true, editor: true, viewer: true },
    },
    {
      name: 'a console admin keeps only can_view_archived on an archived workspace (AE4)',
      user: user(ids.platformAdmin),
      object: ids.archived,
      expect: { admin: true, can_view: false, can_edit: false, can_manage: false, can_view_archived: true },
    },
  ];
}
