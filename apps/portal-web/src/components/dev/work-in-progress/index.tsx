import { InlineAlert } from '@repo/design-system/components/inline-alert';
import type { JSX } from 'react';

export interface WorkInProgressProps {
  /** What's unfinished, and what will finish it. */
  description: string;
}

/**
 * Marks something on a dev page as unfinished, in a warning alert so it isn't missed. Every one says "Work in
 * progress", so they're easy to find on a page and in the code.
 */
export function WorkInProgress({ description }: Readonly<WorkInProgressProps>): JSX.Element {
  return <InlineAlert variant="warning" title="Work in progress" description={description} />;
}
