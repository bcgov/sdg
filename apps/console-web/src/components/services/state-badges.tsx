import type { OpenState, ServiceState } from '../../api/services';
import { STATE_LABELS } from './labels';

import styles from '../platform/platform.module.css';
import ownStyles from './services.module.css';

const COLOURS: Readonly<Record<ServiceState, string | undefined>> = {
  draft: undefined,
  returned: styles['badgePending'],
  in_review: ownStyles['badgeInfo'],
  published: styles['badgeActive'],
  unpublished: undefined,
};

/** A service's state, and beside "Published" where its new draft stands, if it has one. */
export function StateBadges({ state, openState }: Readonly<{ state: ServiceState; openState: OpenState | null }>) {
  const shown: readonly ServiceState[] = state === 'published' && openState ? [state, openState] : [state];
  return (
    <span className={styles.statusCell}>
      {shown.map((each) => (
        <span key={each} className={[styles.badge, COLOURS[each]].filter(Boolean).join(' ')}>
          {STATE_LABELS[each]}
        </span>
      ))}
    </span>
  );
}
