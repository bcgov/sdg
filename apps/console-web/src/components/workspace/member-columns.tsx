import { Button } from '@repo/design-system/components/button';
import { dataTableColumnHelper } from '@repo/design-system/components/data-table';
import { Select } from '@repo/design-system/components/select';
import { TagGroup, TagList } from '@repo/design-system/components/tag';
import { useCallback, useMemo } from 'react';
import type { Key } from 'react-aria-components';

import type { Member } from '../../api/members';
import { WORKSPACE_ROLE_LABELS, WORKSPACE_ROLES, type WorkspaceRole } from '../../api/workspaces';
import { PENDING_LABELS } from './member-feedback';

/** What the columns need from the page: who may change rows, the sole admin, and the actions. */
export interface MemberColumnsContext {
  readonly canManage: boolean;
  /** The workspace's only active admin, whose controls are off; null when it has several. */
  readonly soleAdminId: string | null;
  /** The id of the visible text that explains why, which the disabled controls point to. */
  readonly soleAdminNoteId: string;
  /** Roles chosen and not yet answered, by principal id. */
  readonly chosen: Readonly<Record<string, WorkspaceRole>>;
  readonly busy: string | null;
  readonly onChangeRole: (member: Member, role: WorkspaceRole) => void;
  readonly onRemove: (member: Member) => void;
}

const ROLE_ITEMS = WORKSPACE_ROLES.map((role) => ({ id: role, label: WORKSPACE_ROLE_LABELS[role] }));

const isRole = (key: Key | null): key is WorkspaceRole => WORKSPACE_ROLES.some((role) => role === key);

/** A row's controls are off for the sole admin, and while the row's removal is pending. */
function isLocked(member: Member, context: MemberColumnsContext): boolean {
  return member.principalId === context.soleAdminId || member.pending === 'removal';
}

function RoleCell({ member, context }: Readonly<{ member: Member; context: MemberColumnsContext }>) {
  const { onChangeRole, chosen, busy, soleAdminId, soleAdminNoteId } = context;
  const change = useCallback(
    (key: Key | null) => {
      if (isRole(key) && key !== (chosen[member.principalId] ?? member.role)) onChangeRole(member, key);
    },
    [chosen, member, onChangeRole],
  );
  if (!context.canManage) return <>{WORKSPACE_ROLE_LABELS[member.role]}</>;
  return (
    <Select
      aria-label={`Role for ${member.displayName}`}
      aria-describedby={member.principalId === soleAdminId ? soleAdminNoteId : undefined}
      size="small"
      items={ROLE_ITEMS}
      value={chosen[member.principalId] ?? member.role}
      onChange={change}
      isDisabled={isLocked(member, context) || busy !== null}
    />
  );
}

function StateCell({ member }: Readonly<{ member: Member }>) {
  const items = useMemo(
    () =>
      member.pending
        ? [
            {
              id: member.pending,
              textValue: PENDING_LABELS[member.pending],
              color: member.pending === 'access' ? ('blue' as const) : ('yellow' as const),
            },
          ]
        : [],
    [member.pending],
  );
  if (!member.pending) return <>—</>;
  return (
    <TagGroup aria-label={`State of ${member.displayName}`}>
      <TagList items={items} />
    </TagGroup>
  );
}

function RemoveCell({ member, context }: Readonly<{ member: Member; context: MemberColumnsContext }>) {
  const { onRemove, busy, soleAdminId, soleAdminNoteId } = context;
  const remove = useCallback(() => onRemove(member), [member, onRemove]);
  return (
    <Button
      size="small"
      variant="secondary"
      danger
      aria-label={`Remove ${member.displayName}`}
      aria-describedby={member.principalId === soleAdminId ? soleAdminNoteId : undefined}
      isDisabled={isLocked(member, context) || (busy !== null && busy !== member.principalId)}
      isPending={busy === member.principalId}
      onPress={remove}
    >
      Remove
    </Button>
  );
}

const column = dataTableColumnHelper<Member>();

/** Name (the row header), email, role and state; admins also get the role Select and Remove. */
export function memberColumns(context: MemberColumnsContext) {
  const columns = [
    column.accessor('displayName', { id: 'name', header: 'Name' }),
    column.accessor((member) => member.email ?? '', { id: 'email', header: 'Email' }),
    column.accessor('role', {
      header: 'Role',
      cell: (info) => <RoleCell member={info.row.original} context={context} />,
    }),
    column.display({ id: 'state', header: 'State', cell: (info) => <StateCell member={info.row.original} /> }),
  ];
  if (!context.canManage) return columns;
  return [
    ...columns,
    column.display({
      id: 'actions',
      header: 'Actions',
      cell: (info) => <RemoveCell member={info.row.original} context={context} />,
    }),
  ];
}
