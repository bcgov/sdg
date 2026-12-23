import { createFileRoute } from '@tanstack/react-router';

import { BadgePage } from '../../components/dev/badge-page';

export const Route = createFileRoute('/dev/badge')({
  component: BadgePage,
});
