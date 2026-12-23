import { Button, type ButtonProps } from '@repo/design-system/components/button';
import { Tooltip, TooltipTrigger } from '@repo/design-system/components/tooltip';

import { LAST_ADMIN_TOOLTIP } from './member-feedback';

import styles from './workspace.module.css';

type LastAdminButtonProps = Omit<ButtonProps, 'isDisabled' | 'onPress' | 'aria-disabled'>;

/**
 * Leave or Remove for a workspace's only admin: off, with a tooltip saying why. It is `aria-disabled` and does nothing
 * when pressed, since a natively disabled button takes neither the pointer nor focus and could never show its tooltip.
 */
export function LastAdminButton(props: Readonly<LastAdminButtonProps>) {
  return (
    <span className={styles.locked}>
      <TooltipTrigger delay={300}>
        <Button {...props} aria-disabled="true" />
        <Tooltip placement="top">{LAST_ADMIN_TOOLTIP}</Tooltip>
      </TooltipTrigger>
    </span>
  );
}
