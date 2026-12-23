import { createFileRoute } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { DevPagePath } from '../../components/dev/dev-pages';
import { PatternPage } from '../../components/dev/pattern-page';

export const Route = createFileRoute('/dev/detail-page')({
  component: DetailPagePattern,
});

const BUILT_FROM: readonly DevPagePath[] = [
  '/dev/section',
  '/dev/details',
  '/dev/tag',
  '/dev/button',
  '/dev/link',
  '/dev/dialog',
];

const INCLUDES = (
  <>
    <li>A heading with the item&apos;s name and its status as a tag.</li>
    <li>Its details as label and value pairs, in titled sections.</li>
    <li>Its actions, with a confirmation dialog before anything destructive.</li>
    <li>A way back to the list it came from.</li>
    <li>Not found and not allowed states.</li>
    <li>Tests for each state, and an accessibility check.</li>
  </>
);

const SEEN_IN = <li>The profile details on the signed-in Settings page in portal-web.</li>;

function DetailPagePattern(): JSX.Element {
  return <PatternPage to="/dev/detail-page" builtFrom={BUILT_FROM} includes={INCLUDES} seenIn={SEEN_IN} />;
}
