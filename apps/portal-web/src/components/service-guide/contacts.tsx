import { Details, type DetailsItem } from '@repo/design-system/components/details';
import { FormattedText } from '@repo/design-system/components/formatted-text';
import { Link } from '@repo/design-system/components/link';
import { useMemo } from 'react';

import type { ContactPoint } from '../../api/service-guide';
import { trimHttpsUrl } from '../../api/services';
import { contactHref } from '../contact-information/contact-href';
import { NewTabLink } from '../new-tab-link';
import { EXTERNAL_ICON } from './external-icon';
import { numbered } from './numbered';

import styles from './service-guide.module.css';

function detailsOf({ hasTelephone, hasEmail, contactPage, openingHours }: ContactPoint): DetailsItem[] {
  const page = trimHttpsUrl(contactPage);
  const items = [
    {
      id: 'phone',
      label: 'Phone',
      value: hasTelephone && <Link href={contactHref('phone', hasTelephone)}>{hasTelephone}</Link>,
    },
    {
      id: 'email',
      label: 'Email',
      value: hasEmail && <Link href={contactHref('email', hasEmail)}>{hasEmail}</Link>,
    },
    {
      id: 'page',
      label: 'Web page',
      value: page && (
        <NewTabLink href={page} iconRight={EXTERNAL_ICON}>
          Go to the contact page
        </NewTabLink>
      ),
    },
    { id: 'hours', label: 'Hours', value: openingHours && <FormattedText text={openingHours.en} /> },
  ];
  return items.filter(({ value }) => Boolean(value));
}

function Contact({ contact }: Readonly<{ contact: ContactPoint }>) {
  const items = useMemo(() => detailsOf(contact), [contact]);
  const { purpose } = contact.sdg;
  return (
    <div className={styles['contact']}>
      {purpose && <h3 className={styles['subheading']}>{purpose.en}</h3>}
      <Details items={items} bordered />
    </div>
  );
}

/** Each contact's details, whichever of them it has, under what the contact is for. */
export function Contacts({ contacts }: Readonly<{ contacts: readonly ContactPoint[] }>) {
  return (
    <div className={styles['contacts']}>
      {numbered(contacts).map(({ position, item: contact }) => (
        <Contact key={position} contact={contact} />
      ))}
    </div>
  );
}
