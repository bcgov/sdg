import { Button } from '@repo/design-system/components/button';
import { faAngleLeft, faAngleRight, FontAwesomeIcon } from '@repo/design-system/icons';
import { useCallback } from 'react';

import styles from './services-page.module.css';

const PREVIOUS_ICON = <FontAwesomeIcon icon={faAngleLeft} aria-hidden="true" />;
const NEXT_ICON = <FontAwesomeIcon icon={faAngleRight} aria-hidden="true" />;

interface ServicesPaginationProps {
  /** Total number of pages available. */
  pageCount: number;
  /** 1-based active page; defaults to `1` for placeholder/single-page views. */
  currentPage?: number;
  /** Called with the target 1-based page when a visitor picks another page. */
  onPageChange?: (page: number) => void;
  /** The results count beside the controls. */
  summary: string;
}

/** Previous, the page numbers, Next and the results count. */
export function ServicesPagination({
  pageCount,
  currentPage = 1,
  onPageChange,
  summary,
}: Readonly<ServicesPaginationProps>) {
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1);
  const goToPrevious = useCallback(() => {
    if (currentPage > 1) onPageChange?.(currentPage - 1);
  }, [currentPage, onPageChange]);
  const goToNext = useCallback(() => {
    if (currentPage < pageCount) onPageChange?.(currentPage + 1);
  }, [currentPage, pageCount, onPageChange]);

  return (
    <nav className={styles['pagination']} aria-label="Pagination">
      <div className={styles['pages']}>
        <Button
          variant="tertiary"
          isIconButton
          isDisabled={currentPage <= 1}
          aria-label="Previous page"
          onPress={goToPrevious}
        >
          {PREVIOUS_ICON}
        </Button>
        {pages.map((page) => (
          <PageButton key={page} page={page} isCurrent={page === currentPage} onPageChange={onPageChange} />
        ))}
        <Button
          variant="tertiary"
          isIconButton
          isDisabled={currentPage >= pageCount}
          aria-label="Next page"
          onPress={goToNext}
        >
          {NEXT_ICON}
        </Button>
      </div>
      <p className={styles['count']}>{summary}</p>
    </nav>
  );
}

interface PageButtonProps {
  page: number;
  isCurrent: boolean;
  onPageChange?: (page: number) => void;
}

function PageButton({ page, isCurrent, onPageChange }: Readonly<PageButtonProps>) {
  const handlePress = useCallback(() => {
    if (!isCurrent) onPageChange?.(page);
  }, [isCurrent, onPageChange, page]);

  return (
    <Button
      variant={isCurrent ? 'primary' : 'tertiary'}
      aria-label={`Page ${page}`}
      aria-current={isCurrent ? 'page' : undefined}
      onPress={handlePress}
    >
      {page}
    </Button>
  );
}
