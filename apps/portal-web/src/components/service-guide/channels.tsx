import { FormattedText } from '@repo/design-system/components/formatted-text';

import type { Channel } from '../../api/service-guide';
import { trimHttpsUrl } from '../../api/services';
import { NewTabLink } from '../new-tab-link';
import { EXTERNAL_ICON } from './external-icon';
import { numbered } from './numbered';

import styles from './service-guide.module.css';

/** The access type, from core-api's list, whose link is the service itself rather than a page about it. */
const ONLINE = 'online';

function ChannelLink({ channel }: Readonly<{ channel: Channel }>) {
  const href = trimHttpsUrl(channel.sdg.accessURL);
  if (!href) return null;
  if (channel.type.id === ONLINE) {
    return (
      <NewTabLink href={href} isButton buttonVariant="primary" iconRight={EXTERNAL_ICON}>
        Go to the online service
      </NewTabLink>
    );
  }
  return (
    <NewTabLink href={href} isButton buttonVariant="secondary" iconRight={EXTERNAL_ICON}>
      {`Learn more: ${channel.type.prefLabel.en}`}
    </NewTabLink>
  );
}

/** Each way to access the service, with the link that is the guide's main action (R27, R28). */
export function Channels({ channels }: Readonly<{ channels: readonly Channel[] }>) {
  return (
    <ul className={styles['channels']}>
      {numbered(channels).map(({ position, item: channel }) => (
        <li key={position} className={styles['channel']}>
          <h3 className={styles['channelType']}>{channel.type.prefLabel.en}</h3>
          {channel.description && <FormattedText text={channel.description.en} />}
          {channel.openingHours && (
            <div>
              <p className={styles['rowTitle']}>Hours</p>
              <FormattedText text={channel.openingHours.en} />
            </div>
          )}
          <ChannelLink channel={channel} />
        </li>
      ))}
    </ul>
  );
}
