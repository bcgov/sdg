import { Heading } from '@repo/design-system/components/heading';
import {
  type ComponentProps,
  createContext,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import { createPortal } from 'react-dom';

import styles from './page-header.module.css';

interface PageHeaderState {
  /** Where the page's actions go: the end of the title's row. */
  readonly actions: HTMLElement | null;
  readonly setActions: (element: HTMLElement | null) => void;
  /** The page shows its own `h1` (`DetailHeading`), so the shell shows none. */
  readonly hasOwnTitle: boolean;
  readonly setHasOwnTitle: (hasOwnTitle: boolean) => void;
}

const PageHeaderContext = createContext<PageHeaderState | null>(null);

function usePageHeader(): PageHeaderState {
  const state = useContext(PageHeaderContext);
  if (!state) throw new Error('the page header must be used inside PageHeaderProvider');
  return state;
}

/** Joins the shell's title row and the page under it, which may fill its actions or take over the `h1`. */
export function PageHeaderProvider({ children }: Readonly<{ children: ReactNode }>) {
  const [actions, setActions] = useState<HTMLElement | null>(null);
  const [hasOwnTitle, setHasOwnTitle] = useState(false);
  const value = useMemo(() => ({ actions, setActions, hasOwnTitle, setHasOwnTitle }), [actions, hasOwnTitle]);
  return <PageHeaderContext value={value}>{children}</PageHeaderContext>;
}

interface PageHeaderProps {
  readonly title: string;
  /** One line on what the page is for. */
  readonly description?: string;
  /**
   * The page is about one thing, whose name heads its content (`DetailHeading`). Until that has loaded, or when it
   * can't, the title is only read out, so nothing jumps when the heading arrives.
   */
  readonly isDetail: boolean;
}

/** The page's `h1` with its actions at the other end: the shell renders it above every signed-in page. */
export function PageHeader({ title, description, isDetail }: PageHeaderProps) {
  const { setActions, hasOwnTitle } = usePageHeader();
  if (hasOwnTitle) return null;
  return (
    <div className={isDetail ? styles.visuallyHidden : styles.header}>
      <div className={styles.text}>
        <Heading level={1}>{title}</Heading>
        {description ? <p className={styles.description}>{description}</p> : null}
      </div>
      <div ref={setActions} className={styles.actions} />
    </div>
  );
}

/** Puts a page's main buttons in its title's row. */
export function PageActions({ children }: Readonly<{ children: ReactNode }>) {
  const { actions } = usePageHeader();
  return actions && createPortal(children, actions);
}

/** A detail page's name for its subject, as the page's `h1` in place of the shell's. */
export function DetailHeading(props: Readonly<Omit<ComponentProps<typeof Heading>, 'level'>>) {
  const { setHasOwnTitle } = usePageHeader();
  // Before paint, so the page never shows two titles or none.
  useLayoutEffect(() => {
    setHasOwnTitle(true);
    return () => setHasOwnTitle(false);
  }, [setHasOwnTitle]);
  return <Heading {...props} level={1} />;
}
