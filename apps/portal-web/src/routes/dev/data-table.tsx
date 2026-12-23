import { createFileRoute } from '@tanstack/react-router';

import { DataTablePage } from '../../components/dev/data-table-page';
import { stringParams, type StringSearch } from '../../components/dev/data-table-page/string-search';

export const Route = createFileRoute('/dev/data-table')({
  // Each example table keeps its search, filters, sort and page here, under its own prefix.
  validateSearch: (search: Record<string, unknown>): StringSearch => stringParams(search),
  component: DataTablePage,
});
