import { Link as DesignSystemLink } from '@repo/design-system/components/link';
import { createLink } from '@tanstack/react-router';

export const Link = createLink(DesignSystemLink);

/**
 * For a link to a page above the current one. The router would otherwise mark it as the current page, and replace the
 * design system's classes with its own.
 */
export const TO_PARENT = { exact: true };
