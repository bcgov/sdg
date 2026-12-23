import { Form } from '@repo/design-system/components/form';
import { Text } from '@repo/design-system/components/text';
import { useLocation } from '@tanstack/react-router';
import { type SyntheticEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { textOf } from '../../api/localized';
import type { ServiceContent } from '../../api/service-content';
import type { ConsoleService, ServiceVersion } from '../../api/services';
import { ConfirmDialog } from '../confirm-dialog';
import type { OrganizationChoices } from '../organizations/use-organizations';
import { ErrorSummary, SectionList, StillNeeded } from './error-summary';
import { goToSection } from './focus';
import { FormProvider, useFormEdits } from './form-context';
import { listErrors } from './form-errors';
import { OrganizationsSection } from './organizations-section';
import { RelatedServicesSection } from './related-services-section';
import {
  ChannelsSection,
  ContactsSection,
  CostsSection,
  DocumentsSection,
  EligibilitySection,
  LegislationSection,
  OutputsSection,
} from './row-sections';
import { SaveBar } from './save-bar';
import { CheckboxSection, DescriptionSection, NameSection, ProcessingTimeSection } from './single-sections';
import { useEditingKeepAlive } from './use-editing-keep-alive';
import { useServiceDraft } from './use-service-draft';
import { useUnsavedChanges } from './use-unsaved-changes';

import styles from './service-form.module.css';

/** What the form opens with. Later reads never change it, so nothing typed is lost to one. */
export interface FormStart {
  readonly draft: ServiceVersion;
  readonly choices: OrganizationChoices;
}

/** What the form calls an organization or a list entry, for a refusal that names it by its place. */
function useChoiceNames({ choices, draft }: FormStart) {
  return useMemo(() => {
    const { lists, organizations } = choices;
    const { hasCompetentAuthority, addressee, spatial, isGroupedBy, relatedService } = draft.content;
    const labelled = [
      ...hasCompetentAuthority,
      ...organizations,
      ...lists.audiences,
      ...lists.regions,
      ...lists.events,
      ...addressee,
      ...spatial,
      ...isGroupedBy,
    ].map(({ id, prefLabel }) => [id, textOf(prefLabel)] as const);
    const names = new Map([...labelled, ...relatedService.map(({ id, name }) => [id, textOf(name)] as const)]);
    return (id: string) => names.get(id);
  }, [choices, draft]);
}

/** An address such as `…/edit#hasCost`, which the service's page links to, opens at that section. */
function useSectionInAddress(): void {
  const hash = useLocation({ select: (location) => location.hash });
  useEffect(() => {
    if (hash) goToSection(hash);
  }, [hash]);
}

/** Moves to the summary once a refused save has filled it. */
function useErrorFocus() {
  const summary = useRef<HTMLElement>(null);
  const [refusals, setRefusals] = useState(0);
  useEffect(() => {
    if (refusals > 0) summary.current?.focus();
  }, [refusals]);
  const refused = useCallback(() => setRefusals((count) => count + 1), []);
  return { summary, refused };
}

/** Every section, in R7's order. */
function Sections() {
  return (
    <>
      <NameSection />
      <DescriptionSection />
      <OrganizationsSection />
      <CheckboxSection id="addressee" list="audiences" hint="Choose everyone it is meant for." />
      <ChannelsSection />
      <EligibilitySection />
      <DocumentsSection />
      <CostsSection />
      <ProcessingTimeSection />
      <OutputsSection />
      <ContactsSection />
      <CheckboxSection id="spatial" list="regions" hint="Where someone must be to use it." />
      <LegislationSection />
      <CheckboxSection id="isGroupedBy" list="events" hint="Moments when someone may need it." />
      <RelatedServicesSection />
    </>
  );
}

interface ServiceFormProps {
  service: Pick<ConsoleService, 'id' | 'workspaceId'>;
  start: FormStart;
}

/** Every section of a service's guide in one form, saved as a whole (KTD14). */
export function ServiceForm({ service, start }: Readonly<ServiceFormProps>) {
  const { summary, refused } = useErrorFocus();
  const nameOf = useChoiceNames(start);
  const draft = useServiceDraft({ service, draft: start.draft, nameOf, onRefused: refused });
  const { values, errors, version, hasChanges, save, change } = draft;
  const edits = useFormEdits(change);
  const leaving = useUnsavedChanges(hasChanges);
  const [said, setSaid] = useState('');
  useEditingKeepAlive();
  useSectionInAddress();
  const { choices } = start;
  const saved: ServiceContent = version.content;
  const form = useMemo(
    () => ({ serviceId: service.id, values, errors, choices, saved, edits, announce: setSaid }),
    [service.id, values, errors, choices, saved, edits],
  );
  const submit = useCallback(
    (event: SyntheticEvent<HTMLFormElement>) => {
      event.preventDefault();
      save();
    },
    [save],
  );
  return (
    <FormProvider value={form}>
      <div className={styles.layout}>
        <SectionList />
        <Form className={styles.form} validationBehavior="aria" onSubmit={submit}>
          <StillNeeded missing={version.missing} />
          <ErrorSummary errors={listErrors(errors, values)} summaryRef={summary} />
          <Sections />
          <output className={styles.visuallyHidden} aria-label="Form updates">
            {said}
          </output>
          <SaveBar {...draft} workspaceId={service.workspaceId} serviceId={service.id} onDismiss={draft.dismiss} />
        </Form>
      </div>
      <ConfirmDialog
        isOpen={leaving.isAsking}
        title="Leave without saving?"
        confirmLabel="Leave"
        isPending={false}
        onConfirm={leaving.leave}
        onCancel={leaving.stay}
      >
        <Text elementType="p">What you changed since the last save will be lost.</Text>
      </ConfirmDialog>
    </FormProvider>
  );
}
