import { Button } from '@repo/design-system/components/button';
import { InlineAlert } from '@repo/design-system/components/inline-alert';
import { Text } from '@repo/design-system/components/text';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useId } from 'react';

import { apiErrorKind } from '../../api/http';
import { textOf } from '../../api/localized';
import { type Organization, organizationQueryOptions } from '../../api/organizations';
import { ConfirmDialog } from '../confirm-dialog';
import { DetailHeading } from '../page-header';
import { loadFailureNotice, NoticeAlert } from '../service-clients/notice';
import { OrganizationDialog } from './organization-dialog';
import { OrganizationFacts } from './organization-facts';
import { RetiredBadge } from './retired-badge';
import { type OrganizationActions, useOrganizationActions } from './use-organization-actions';

import styles from '../platform/platform.module.css';

interface OrganizationProps {
  organization: Organization;
  actions: OrganizationActions;
}

/** The name and status, with Edit details, and Retire or Restore. */
function OrganizationHeader({ organization, actions }: Readonly<OrganizationProps>) {
  const headingId = useId();
  return (
    <section className={styles.header} aria-labelledby={headingId}>
      <div className={styles.titleRow}>
        <DetailHeading id={headingId}>{textOf(organization.prefLabel)}</DetailHeading>
        <RetiredBadge organization={organization} />
      </div>
      <div className={styles.actions}>
        <Button size="small" variant="secondary" onPress={actions.edit}>
          Edit details
        </Button>
        {organization.sdg.retiredAt === null ? (
          <Button size="small" variant="secondary" danger onPress={actions.askRetire}>
            Retire
          </Button>
        ) : (
          <Button size="small" variant="secondary" isPending={actions.isPending} onPress={actions.restore}>
            Restore
          </Button>
        )}
      </div>
    </section>
  );
}

function RetireDialog({ organization, actions }: Readonly<OrganizationProps>) {
  const name = textOf(organization.prefLabel);
  return (
    <ConfirmDialog
      isOpen={actions.dialog === 'retire'}
      title={`Retire ${name}?`}
      confirmLabel="Retire"
      isPending={actions.isPending}
      onConfirm={actions.retire}
      onCancel={actions.close}
    >
      <Text elementType="p">
        Published guides that name it keep naming it, but it can’t be chosen for services any more. You can restore it
        later.
      </Text>
    </ConfirmDialog>
  );
}

/** The header, the confirmation or failure of the latest action, and the details. */
function OrganizationDetail({ organization }: Readonly<{ organization: Organization }>) {
  const actions = useOrganizationActions(organization);
  return (
    <>
      <div className={styles.notices}>
        <output className={styles.status} aria-label="Organization updates">
          {actions.status && <InlineAlert variant="success" description={actions.status} />}
        </output>
        {actions.notice && <NoticeAlert notice={actions.notice} onDismiss={actions.dismiss} />}
      </div>
      <OrganizationHeader organization={organization} actions={actions} />
      <OrganizationFacts organization={organization} />
      <OrganizationDialog
        title="Edit details"
        submitLabel="Save"
        organization={organization}
        isOpen={actions.dialog === 'edit'}
        onSaved={actions.onEdited}
        onClose={actions.close}
      />
      <RetireDialog organization={organization} actions={actions} />
    </>
  );
}

/** Platform › Organizations › one organization. */
export function OrganizationDetailPage({ organizationId }: Readonly<{ organizationId: string }>) {
  const { data, error, refetch } = useQuery(organizationQueryOptions(organizationId));
  const retry = useCallback(() => void refetch(), [refetch]);
  let body;
  if (data) body = <OrganizationDetail organization={data} />;
  else if (apiErrorKind(error) === 'not-found') body = <Text elementType="p">There is no such organization.</Text>;
  else if (error) {
    const notice = loadFailureNotice(error, 'This organization', retry);
    body = notice && <NoticeAlert notice={notice} />;
  } else body = <Text elementType="p">Loading the organization…</Text>;
  return <div className={styles.page}>{body}</div>;
}
