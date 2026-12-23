import { useLocation, useMatches, useParams } from '@tanstack/react-router';

import { hrefOf, type NavTarget, parentTarget } from './nav-items';
import { SidebarLink } from './sidebar-nav';
import { usePageTitle, useServiceName } from './use-page-title';
import { useShellState } from './use-shell-state';

import styles from './top-bar.module.css';

const NO_PARAMS = {};
/** A parent's path starts the current page's, which alone must not mark the parent as the current page. */
const EXACT = { exact: true };

/** Where the page is: Platform, or the workspace; none until the shell knows, and for staff outside a workspace. */
function useRootCrumb(): NavTarget | null {
  const shell = useShellState();
  if (shell.status !== 'ready') return null;
  const { mode, current } = shell;
  if (mode.mode === 'platform') return { label: 'Platform', to: '/dashboard' };
  if (mode.mode === 'none') return null;
  const params = { workspaceId: mode.workspaceId };
  return { label: current?.name ?? 'Workspace', to: '/w/$workspaceId/overview', params };
}

function CrumbLink({ crumb }: Readonly<{ crumb: NavTarget }>) {
  const pathname = useLocation({ select: (location) => location.pathname });
  return (
    <li className={styles.crumb}>
      {hrefOf(crumb) === pathname ? (
        <span className={styles.crumbLabel}>{crumb.label}</span>
      ) : (
        <SidebarLink
          to={crumb.to}
          params={'params' in crumb ? crumb.params : NO_PARAMS}
          activeOptions={EXACT}
          className={styles.crumbLabel}
        >
          {crumb.label}
        </SidebarLink>
      )}
      <span aria-hidden="true">/</span>
    </li>
  );
}

/**
 * Platform or the workspace, then the route's `staticData.parents`, then the page itself (`usePageTitle`).
 */
export function Breadcrumb() {
  const root = useRootCrumb();
  const pageParents = useMatches({ select: (matches) => matches.at(-1)?.staticData.parents });
  const params = useParams({ strict: false });
  const serviceName = useServiceName();
  const title = usePageTitle();
  const declared = (pageParents ?? []).map((parent) => {
    const isService = parent.to === '/w/$workspaceId/services/$serviceId';
    return parentTarget(isService && serviceName ? { ...parent, label: serviceName } : parent, params);
  });
  const parents = [root, ...declared].filter((crumb) => crumb !== null);
  return (
    <nav aria-label="Breadcrumb" className={styles.breadcrumb}>
      <ol className={styles.crumbs}>
        {parents.map((crumb) => (
          <CrumbLink key={hrefOf(crumb)} crumb={crumb} />
        ))}
        <li className={styles.current} aria-current="page">
          {title}
        </li>
      </ol>
    </nav>
  );
}
