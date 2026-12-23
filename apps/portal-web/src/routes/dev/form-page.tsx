import { createFileRoute } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { DevPagePath } from '../../components/dev/dev-pages';
import { PatternPage } from '../../components/dev/pattern-page';

export const Route = createFileRoute('/dev/form-page')({
  component: FormPagePattern,
});

const BUILT_FROM: readonly DevPagePath[] = [
  '/dev/text-field',
  '/dev/radio',
  '/dev/select',
  '/dev/button',
  '/dev/dialog',
];

const INCLUDES = (
  <>
    <li>Every field with a visible label, and hints where they help.</li>
    <li>Errors shown beside each field and in a summary at the top that links to them.</li>
    <li>Focus moved to the summary when a submit fails.</li>
    <li>Primary and secondary actions in the expected order.</li>
    <li>A confirmation when it&apos;s submitted.</li>
    <li>Tests for validation and submission, and an accessibility check.</li>
  </>
);

function FormPagePattern(): JSX.Element {
  return <PatternPage to="/dev/form-page" builtFrom={BUILT_FROM} includes={INCLUDES} />;
}
