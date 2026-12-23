import { useEffect, useState } from 'react';

/**
 * Of the headings above the middle of the viewport, the lowest one is the section being read. Watches every heading and
 * re-picks whenever one crosses that line.
 */
export function useCurrentSection(ids: readonly string[]): string | undefined {
  const [current, setCurrent] = useState<string | undefined>(ids[0]);
  // A new array each render; the joined ids only change when the sections do.
  const idList = ids.join(' ');

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const headings = idList
      .split(' ')
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (headings.length === 0) return undefined;

    const pick = (): void => {
      const line = window.innerHeight / 2;
      const above = headings.filter((h) => h.getBoundingClientRect().top <= line);
      setCurrent((above.at(-1) ?? headings[0])?.id);
    };
    const observer = new IntersectionObserver(pick, { rootMargin: '0px 0px -50% 0px' });
    for (const heading of headings) observer.observe(heading);
    return () => observer.disconnect();
  }, [idList]);

  return current;
}
