import { createFileRoute } from '@tanstack/react-router';

import { DetailsPage } from '../../components/dev/details-page';

export const Route = createFileRoute('/dev/details')({
  component: DetailsPage,
});
