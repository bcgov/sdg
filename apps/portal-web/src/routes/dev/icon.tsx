import { createFileRoute } from '@tanstack/react-router';

import { IconPage } from '../../components/dev/icon-page';

export const Route = createFileRoute('/dev/icon')({
  component: IconPage,
});
