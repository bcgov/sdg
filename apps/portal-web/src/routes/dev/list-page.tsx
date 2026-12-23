import { createFileRoute } from '@tanstack/react-router';
import type { JSX } from 'react';

import type { DevPagePath } from '../../components/dev/dev-pages';
import { PatternPage } from '../../components/dev/pattern-page';

export const Route = createFileRoute('/dev/list-page')({
  component: ListPagePattern,
});

const BUILT_FROM: readonly DevPagePath[] = [
  '/dev/data-table',
  '/dev/pagination',
  '/dev/text-field',
  '/dev/radio',
  '/dev/select',
  '/dev/card',
];

const INCLUDES = (
  <>
    <li>A page heading and a search field.</li>
    <li>Filters, beside the results on wide screens and in a sheet on narrow ones.</li>
    <li>Results as a table or a list of cards, with paging.</li>
    <li>Search, filters, sort and page kept in the URL, so the back button and shared links work.</li>
    <li>Empty, loading and error states.</li>
    <li>Tests for each state, and an accessibility check with keyboard tab order at each breakpoint.</li>
  </>
);

const SEEN_IN = (
  <>
    <li>The Services page in portal-web: search, a type filter and pagination.</li>
    <li>Feature flags in console-web: a DataTable with its state in the URL.</li>
  </>
);

function ListPagePattern(): JSX.Element {
  return <PatternPage to="/dev/list-page" builtFrom={BUILT_FROM} includes={INCLUDES} seenIn={SEEN_IN} />;
}
