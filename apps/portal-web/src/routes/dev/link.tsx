import { createFileRoute } from '@tanstack/react-router';

import { LinkPage } from '../../components/dev/link-page';

export const Route = createFileRoute('/dev/link')({
  component: LinkPage,
});
