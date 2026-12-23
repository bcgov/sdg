import { createFileRoute } from '@tanstack/react-router';

import { TabsPage } from '../../components/dev/tabs-page';

export const Route = createFileRoute('/dev/tabs')({
  component: TabsPage,
});
