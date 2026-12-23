import { Link as UpstreamLink } from '@bcgov/design-system-react-components';
import type { ComponentProps, JSX } from 'react';

import styles from './link.module.css';

export type LinkProps = ComponentProps<typeof UpstreamLink>;

/**
 * The design-system `Link`, with two fixes to upstream's styles:
 * - as a button (`isButton`), it drops the browser's link underline, which upstream's button styles don't remove from
 *   an `<a>`;
 * - as a text link with `iconLeft` or `iconRight`, it lines the icon up with the text, which upstream sets too low.
 * Every other link renders the upstream link untouched.
 */
export function Link(props: LinkProps): JSX.Element {
  if (props.isUnstyled) return <UpstreamLink {...props} />;

  // Upstream spreads props after its own className, so a passed className replaces its classes: restate them.
  const { size = 'medium', buttonVariant = 'primary', danger = false, className, ...rest } = props;

  if (props.isButton) {
    const classes = ['bcds-react-aria-Button', size, buttonVariant, danger && 'danger', styles['button'], className]
      .filter(Boolean)
      .join(' ');
    return <UpstreamLink {...rest} className={classes} />;
  }

  if (props.iconLeft || props.iconRight) {
    const classes = ['bcds-react-aria-Link', size, danger && 'danger', styles['withIcon'], className]
      .filter(Boolean)
      .join(' ');
    return <UpstreamLink {...rest} className={classes} />;
  }

  return <UpstreamLink {...props} />;
}
