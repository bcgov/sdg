import { createFileRoute } from '@tanstack/react-router';

import { PaginationPage } from '../../components/dev/pagination-page';

export const Route = createFileRoute('/dev/pagination')({
  component: PaginationPage,
});
