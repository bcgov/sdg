import { FormattedText } from '@repo/design-system/components/formatted-text';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { useMemo } from 'react';

import type { ConsoleService } from '../../api/services';
import { Link } from '../link';
import { NoticeAlert } from '../service-clients/notice';
import { type GuideSection, SECTION_LABELS } from './labels';
import type { ServiceActions } from './use-service-actions';

import styles from './services.module.css';

const isSection = (property: string): property is GuideSection => property in SECTION_LABELS;

/** What an incomplete draft still needs, each a link to its section of the form. */
function MissingSections({ service, missing }: Readonly<{ service: ConsoleService; missing: readonly string[] }>) {
  const { id, workspaceId } = service;
  const params = useMemo(() => ({ workspaceId, serviceId: id }), [workspaceId, id]);
  return (
    <div className={styles.alert}>
      <strong className={styles.alertTitle}>This guide isn’t finished</strong>
      <p>Nothing was done. Fill in these sections, then try again:</p>
      <ul>
        {missing.map((property) => (
          <li key={property}>
            <Link to="/w/$workspaceId/services/$serviceId/edit" params={params} hash={property}>
              {isSection(property) ? SECTION_LABELS[property] : property}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

interface ServiceAlertsProps {
  service: ConsoleService;
  actions: ServiceActions;
}

/** The confirmation or refusal the latest action left. */
export function ServiceAlerts({ service, actions }: Readonly<ServiceAlertsProps>) {
  const { status, failure, dismiss } = actions;
  return (
    <>
      <output aria-label="Service updates">{status && <InlineAlert variant="success" description={status} />}</output>
      {failure?.kind === 'notice' && <NoticeAlert notice={failure.notice} onDismiss={dismiss} />}
      {failure?.kind === 'incomplete' && (
        <InlineAlert variant="danger" role="alert" isCloseable onClose={dismiss}>
          <MissingSections service={service} missing={failure.missing} />
        </InlineAlert>
      )}
    </>
  );
}

/** Why the reviewer returned the draft, until it is submitted again (R16). */
export function ReturnedComment({ service }: Readonly<{ service: ConsoleService }>) {
  const comment = service.open?.returnComment;
  if (!comment) return null;
  return (
    <InlineAlert variant="warning">
      <div className={styles.alert}>
        <strong className={styles.alertTitle}>Returned for changes</strong>
        <FormattedText text={comment} />
      </div>
    </InlineAlert>
  );
}
