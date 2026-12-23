import { Link } from '@repo/design-system/components/link';
import { FontAwesomeIcon, type IconDefinition } from '@repo/design-system/icons';
import { useId, useMemo } from 'react';

import { useCurrentSection } from './use-current-section';

import styles from './on-this-page.module.css';

export interface PageSection {
  /** The id of the element to jump to. */
  id: string;
  title: string;
  icon: IconDefinition;
}

function SectionLink({ section, isCurrent }: Readonly<{ section: PageSection; isCurrent: boolean }>) {
  const { id, title, icon } = section;
  const iconLeft = useMemo(
    () => <FontAwesomeIcon icon={icon} className={styles['icon']} fixedWidth aria-hidden="true" />,
    [icon],
  );
  return (
    <li className={styles['item']} data-current={isCurrent || undefined}>
      <Link href={`#${id}`} iconLeft={iconLeft} isUnstyled aria-current={isCurrent ? 'location' : undefined}>
        {title}
      </Link>
    </li>
  );
}

/** Links to the page's sections, marking the one being read. */
export function OnThisPage({ sections }: Readonly<{ sections: readonly PageSection[] }>) {
  const current = useCurrentSection(sections.map(({ id }) => id));
  const headingId = useId();
  return (
    <nav aria-labelledby={headingId}>
      <p id={headingId} className={styles['heading']}>
        On this page
      </p>
      <ul className={styles['list']}>
        {sections.map((section) => (
          <SectionLink key={section.id} section={section} isCurrent={section.id === current} />
        ))}
      </ul>
    </nav>
  );
}
