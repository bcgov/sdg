import { InlineAlert } from '@repo/design-system/components/inline-alert';
import type { JSX, ReactNode } from 'react';

import { Link } from '../../link';
import { DevPageLayout } from '../dev-page-layout';
import { devPage, type DevPagePath } from '../dev-pages';
import { DevSection } from '../dev-section';

export interface PatternPageProps {
  to: DevPagePath;
  /** What the pattern will cover, as `<li>` items. */
  includes: ReactNode;
  /** The dev pages for the components it's built from. */
  builtFrom: readonly DevPagePath[];
  /** Where the project already does this, as `<li>` items, if anywhere. */
  seenIn?: ReactNode;
}

/**
 * A planned pattern: a whole page built from the design-system components, meant as a tested, accessible starting
 * point that a person or an AI assistant can copy. For now it lists what the pattern will include.
 */
export function PatternPage({ to, includes, builtFrom, seenIn }: Readonly<PatternPageProps>): JSX.Element {
  const page = devPage(to);

  return (
    <DevPageLayout title={page.title} description={page.description}>
      <InlineAlert
        variant="info"
        title="Planned"
        description="This pattern isn't built yet. This page outlines what it will include."
      />

      <DevSection id="includes" title="What it will include">
        <ul>{includes}</ul>
      </DevSection>

      <DevSection id="built-from" title="Built from">
        <ul>
          {builtFrom.map((path) => (
            <li key={path}>
              <Link to={path}>{devPage(path).title}</Link>
            </li>
          ))}
        </ul>
      </DevSection>

      {seenIn && (
        <DevSection id="seen-in" title="Where we do this today">
          <ul>{seenIn}</ul>
        </DevSection>
      )}

      <DevSection id="why" title="Why patterns">
        <p>
          A pattern is a whole page assembled from approved components, with its tests and accessibility checks
          included. Starting a new page from a pattern, by hand or with an AI assistant, means it begins consistent and
          accessible, and the checks show straight away if a change breaks that.
        </p>
      </DevSection>
    </DevPageLayout>
  );
}
