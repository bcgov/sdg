import { faMagnifyingGlass, faPlus, faShieldHalved, FontAwesomeIcon } from '@repo/design-system/icons';
import { type RefObject, useCallback, useMemo } from 'react';
// The direct react-aria copy, as in the command palette: bcgov has no SearchField or Autocomplete, and a Menu can't
// host a text input, so the switcher is a Popover holding a SearchField and a ListBox.
import {
  Autocomplete,
  Button,
  Dialog,
  Input,
  ListBox,
  ListBoxItem,
  Popover,
  SearchField,
  type Selection,
  useFilter,
} from 'react-aria-components';

import { useOverlayContainer } from './sidebar-context';

import styles from './workspace-switcher.module.css';

/** One row of the switcher's list: a workspace and the caller's role in it. */
export interface SwitcherRow {
  readonly id: string;
  readonly name: string;
  readonly roleLabel: string;
  /** False for a workspace a console admin opened without belonging to it, pinned as the current row. */
  readonly member: boolean;
}

/** Up to two initials, for the workspace's tile. */
export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('');
}

const renderNoMatch = () => <p className={styles.empty}>No workspaces match</p>;

function PlatformEntry({ onPress }: Readonly<{ onPress: () => void }>) {
  return (
    <>
      <Button className={styles.platform} onPress={onPress}>
        <span className={styles.shieldTile} aria-hidden="true">
          <FontAwesomeIcon icon={faShieldHalved} />
        </span>
        <span className={styles.rowText}>
          <span className={styles.rowName}>Platform administration</span>
          <span className={styles.rowRole}>Every workspace, users, flags</span>
        </span>
      </Button>
      <hr className={styles.divider} />
    </>
  );
}

function CreateEntry({ onPress }: Readonly<{ onPress: () => void }>) {
  return (
    <>
      <hr className={styles.divider} />
      <Button className={styles.create} onPress={onPress}>
        <FontAwesomeIcon icon={faPlus} className={styles.createIcon} />
        Create workspace
      </Button>
    </>
  );
}

interface WorkspaceListProps {
  readonly rows: readonly SwitcherRow[];
  readonly currentId: string | null;
  readonly onChoose: (workspaceId: string | null) => void;
}

/** The search field and the filtered list: the search keeps focus while the arrows move through the list. */
function WorkspaceList({ rows, currentId, onChoose }: WorkspaceListProps) {
  const { contains } = useFilter({ sensitivity: 'base' });
  const choose = useCallback(
    (keys: Selection) => onChoose(keys === 'all' ? null : ([...keys][0]?.toString() ?? null)),
    [onChoose],
  );
  const selectedKeys = useMemo(() => (currentId === null ? [] : [currentId]), [currentId]);
  return (
    <Autocomplete filter={contains}>
      {/* oxlint-disable-next-line jsx-a11y/no-autofocus -- the switcher opens onto its search; the popover returns focus on close. */}
      <SearchField className={styles.search} aria-label="Find a workspace" autoFocus>
        <FontAwesomeIcon icon={faMagnifyingGlass} className={styles.searchIcon} />
        <Input className={styles.input} placeholder="Find a workspace" />
      </SearchField>
      <ListBox
        className={styles.list}
        aria-label="Your workspaces"
        items={rows}
        selectionMode="single"
        selectedKeys={selectedKeys}
        onSelectionChange={choose}
        renderEmptyState={renderNoMatch}
      >
        {(row) => (
          <ListBoxItem className={styles.row} id={row.id} textValue={row.name}>
            <span className={styles.tile} aria-hidden="true">
              {initialsOf(row.name)}
            </span>
            <span className={styles.rowName}>{row.name}</span>
            <span className={styles.rowRole}>{row.member ? row.roleLabel : `${row.roleLabel} · Not a member`}</span>
          </ListBoxItem>
        )}
      </ListBox>
    </Autocomplete>
  );
}

interface SwitcherDialogProps {
  readonly triggerRef: RefObject<HTMLElement | null>;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly rows: readonly SwitcherRow[];
  readonly currentId: string | null;
  /** Shows the Platform entry above the list: platform admins only. */
  readonly onPlatform: (() => void) | null;
  /** Shows Create workspace below the list: only for those who can, the platform admins. */
  readonly onCreate: (() => void) | null;
  readonly onChoose: (workspaceId: string | null) => void;
}

/**
 * The switcher's popover: Platform for platform admins, then the search and the caller's workspaces, then
 * Create workspace for platform admins. It opens onto the search, arrows move and Enter chooses, and Escape or a press outside closes it and returns focus to
 * the trigger.
 */
export function SwitcherDialog({
  triggerRef,
  isOpen,
  onOpenChange,
  rows,
  currentId,
  onPlatform,
  onCreate,
  onChoose,
}: SwitcherDialogProps) {
  const container = useOverlayContainer();
  return (
    <Popover
      className={styles.popover}
      triggerRef={triggerRef}
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      placement="bottom start"
      {...(container ? { UNSTABLE_portalContainer: container } : {})}
    >
      <Dialog className={styles.dialog} aria-label="Switch workspace">
        {onPlatform ? <PlatformEntry onPress={onPlatform} /> : null}
        {rows.length > 0 ? (
          <WorkspaceList rows={rows} currentId={currentId} onChoose={onChoose} />
        ) : (
          <p className={styles.empty}>You don't belong to any workspaces.</p>
        )}
        {onCreate ? <CreateEntry onPress={onCreate} /> : null}
      </Dialog>
    </Popover>
  );
}
