import { Card } from '@repo/design-system/components/card';
import { FormattedText } from '@repo/design-system/components/formatted-text';
import {
  faBuilding,
  faCircleInfo,
  faDesktop,
  faEnvelope,
  faEnvelopeOpenText,
  faMobileScreen,
  faPhone,
  type IconDefinition,
} from '@repo/design-system/icons';
import { useMemo } from 'react';

import type { Channel } from '../../api/service-guide';
import { trimHttpsUrl } from '../../api/services';
import { NewTabLink } from '../new-tab-link';
import { EXTERNAL_ICON } from './external-icon';
import { IconTile } from './icon-tile';
import { numbered } from './numbered';

import styles from './service-guide.module.css';

/** The access type, from core-api's list, whose link is the service itself rather than a page about it. */
const ONLINE = 'online';

/** By access type, from core-api's list. */
const ICONS: Readonly<Record<string, IconDefinition>> = {
  [ONLINE]: faDesktop,
  'mobile-app': faMobileScreen,
  phone: faPhone,
  email: faEnvelope,
  'in-person': faBuilding,
  mail: faEnvelopeOpenText,
};

/** The page's main action: the first online way with a web address. */
export function OnlineServiceLink({ channels }: Readonly<{ channels: readonly Channel[] }>) {
  const href = channels
    .filter(({ type }) => type.id === ONLINE)
    .map(({ sdg }) => trimHttpsUrl(sdg.accessURL))
    .find((url) => url !== undefined);
  if (!href) return null;
  return (
    <span className={styles['mainAction']}>
      <NewTabLink href={href} isButton buttonVariant="primary" iconRight={EXTERNAL_ICON}>
        Go to the online service
      </NewTabLink>
    </span>
  );
}

function ChannelCard({ channel }: Readonly<{ channel: Channel }>) {
  const { type, description, openingHours, sdg } = channel;
  const title = type.prefLabel.en;
  const href = trimHttpsUrl(sdg.accessURL);
  const link = useMemo(
    () =>
      href ? (
        <NewTabLink href={href} className={styles['channelLink']} iconRight={EXTERNAL_ICON}>
          {title}
        </NewTabLink>
      ) : undefined,
    [href, title],
  );
  const icon = useMemo(() => <IconTile icon={ICONS[type.id] ?? faCircleInfo} size="large" />, [type.id]);
  return (
    <Card centered className={styles['channel']} icon={icon} title={title} linkElement={link}>
      {description && <FormattedText text={description.en} />}
      {openingHours && (
        <div className={styles['hours']}>
          <p className={styles['rowTitle']}>Hours</p>
          <FormattedText text={openingHours.en} />
        </div>
      )}
    </Card>
  );
}

/** Each way to access the service; a card with a web address links to it (R27, R28). */
export function Channels({ channels }: Readonly<{ channels: readonly Channel[] }>) {
  return (
    <ul className={styles['channels']}>
      {numbered(channels).map(({ position, item: channel }) => (
        <li key={position}>
          <ChannelCard channel={channel} />
        </li>
      ))}
    </ul>
  );
}
