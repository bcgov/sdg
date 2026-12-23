import type { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { isValidElement, type JSX, type ReactElement } from 'react';

import styles from './badge.module.css';

export interface BadgeProps {
  /** A Font Awesome icon, or an element such as an SVG or image logo (`<img src={logo} alt="" />`). */
  icon: IconDefinition | ReactElement;
  /** The icon frame: `medium` 20px, `xlarge` 32px. A Font Awesome glyph fills 80% of it; a logo fills all of it. Defaults to `medium`. */
  size?: 'medium' | 'xlarge';
  /** Glyph colour and background. Defaults to `secondary`. */
  variant?: 'secondary' | 'link' | 'lightBlue' | 'blue';
  /** Names the badge for assistive technology. Without it the badge is decorative and hidden. */
  title?: string;
  className?: string;
}

/** An icon or logo centred in a 40px space, optionally on a coloured circle. */
export function Badge({ icon, size = 'medium', variant = 'secondary', title, className }: BadgeProps): JSX.Element {
  const glyph = isValidElement(icon) ? icon : <FontAwesomeIcon icon={icon} className={styles['glyph']} />;
  const labelling = title ? { role: 'img', 'aria-label': title } : { 'aria-hidden': true };

  return (
    <span
      className={[styles['badge'], styles[size], styles[variant], className].filter(Boolean).join(' ')}
      {...labelling}
    >
      {glyph}
    </span>
  );
}
