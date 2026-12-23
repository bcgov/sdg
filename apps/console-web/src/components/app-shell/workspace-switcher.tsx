import { Button } from '@repo/design-system/components/button';
import { faRotateRight, faShieldHalved, faSort, FontAwesomeIcon } from '@repo/design-system/icons';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useRef, useState } from 'react';

import { RailTooltip } from './sidebar-nav';
import { initialsOf, SwitcherDialog, type SwitcherRow } from './switcher-dialog';
import { roleLabelOf, type ShellState, useShellState } from './use-shell-state';

import styles from './workspace-switcher.module.css';

type Ready = Extract<ShellState, { status: 'ready' }>;

/** What the trigger shows: the current workspace and the caller's role in it, or Platform. */
interface TriggerLook {
  readonly title: string;
  readonly subtitle: string | null;
  readonly platform: boolean;
}

function lookOf(state: Ready): TriggerLook {
  const { current, mode, mine } = state;
  if (mode.mode === 'platform') return { title: 'Platform administration', subtitle: 'Administration', platform: true };
  if (current) return { title: current.name ?? 'Workspace', subtitle: current.roleLabel, platform: false };
  if (mine.workspaces.length === 0) return { title: 'No workspace', subtitle: 'Waiting to be added', platform: false };
  return { title: 'Choose a workspace', subtitle: null, platform: false };
}

/** The caller's workspaces, with a workspace a console admin opened without belonging to it pinned first. */
function rowsOf({ current, mine }: Ready): SwitcherRow[] {
  const rows = mine.workspaces.map((workspace) => ({
    id: workspace.id,
    name: workspace.name,
    roleLabel: roleLabelOf(workspace),
    member: true,
  }));
  if (!current || current.member || current.name === null || current.roleLabel === null) return rows;
  return [{ id: current.id, name: current.name, roleLabel: current.roleLabel, member: false }, ...rows];
}

function SwitcherSkeleton() {
  return (
    <output className={styles.skeleton}>
      <span className={styles.skeletonTile} aria-hidden="true" />
      <span className={styles.visuallyHiddenWhenCollapsed}>Loading workspaces…</span>
    </output>
  );
}

/** An in-place retry, never the "ask to be added" page and never a redirect. */
function SwitcherError({ retry }: Readonly<{ retry: () => void }>) {
  return (
    <div className={styles.error} role="alert">
      <span className={styles.visuallyHiddenWhenCollapsed}>Your workspaces couldn't be loaded.</span>
      <RailTooltip label="Retry">
        <Button variant="tertiary" size="small" onPress={retry}>
          <FontAwesomeIcon icon={faRotateRight} className={styles.icon} />
          <span className={styles.visuallyHiddenWhenCollapsed}>Retry</span>
        </Button>
      </RailTooltip>
    </div>
  );
}

function TriggerContent({ look }: Readonly<{ look: TriggerLook }>) {
  return (
    <>
      {look.platform ? (
        <span className={styles.shieldTile} aria-hidden="true">
          <FontAwesomeIcon icon={faShieldHalved} />
        </span>
      ) : (
        <span className={styles.tile} aria-hidden="true">
          {initialsOf(look.title)}
        </span>
      )}
      <span className={`${styles.triggerText} ${styles.visuallyHiddenWhenCollapsed}`}>
        <span className={styles.triggerTitle}>{look.title}</span>
        {look.subtitle ? <span className={styles.triggerSubtitle}>{look.subtitle}</span> : null}
      </span>
      <FontAwesomeIcon icon={faSort} className={`${styles.chevron} ${styles.visuallyHiddenWhenCollapsed}`} />
    </>
  );
}

function ReadySwitcher({ state }: Readonly<{ state: Ready }>) {
  const router = useRouter();
  const [isOpen, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  const look = lookOf(state);
  const name = look.subtitle && !look.platform ? `${look.title}, ${look.subtitle}` : look.title;
  const currentId = state.current?.id ?? null;
  const open = useCallback(() => setOpen(true), []);
  const choose = useCallback(
    (workspaceId: string | null) => {
      setOpen(false);
      if (workspaceId === null || workspaceId === currentId) return;
      void router.navigate({ to: '/w/$workspaceId/overview', params: { workspaceId } });
    },
    [router, currentId],
  );
  const goPlatform = useCallback(() => {
    setOpen(false);
    void router.navigate({ to: '/dashboard' });
  }, [router]);
  // The dialog belongs to Platform › Workspaces, which then lists the new workspace.
  const create = useCallback(() => {
    setOpen(false);
    void router.navigate({ to: '/workspaces', search: { create: 'true' } });
  }, [router]);
  return (
    <div ref={anchor} className={styles.switcher}>
      <RailTooltip label={look.title}>
        <Button
          variant="tertiary"
          aria-label={`Switch workspace: ${name}`}
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          onPress={open}
        >
          <TriggerContent look={look} />
        </Button>
      </RailTooltip>
      <SwitcherDialog
        triggerRef={anchor}
        isOpen={isOpen}
        onOpenChange={setOpen}
        rows={rowsOf(state)}
        currentId={currentId}
        onPlatform={state.mine.isPlatformAdmin ? goPlatform : null}
        onCreate={state.mine.isPlatformAdmin ? create : null}
        onChoose={choose}
      />
    </div>
  );
}

/**
 * The sidebar's top-left workspace switcher: a skeleton while `console/me/workspaces` loads, a retry
 * when it fails, and otherwise the trigger and its popover. Collapsed to the icon rail, the tile is the trigger.
 */
export function WorkspaceSwitcher() {
  const state = useShellState();
  if (state.status === 'pending') return <SwitcherSkeleton />;
  if (state.status === 'error') return <SwitcherError retry={state.retry} />;
  return <ReadySwitcher state={state} />;
}
