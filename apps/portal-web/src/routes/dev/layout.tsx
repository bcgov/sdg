import { createFileRoute } from '@tanstack/react-router';

import { LayoutPage } from '../../components/dev/layout-page';

export const Route = createFileRoute('/dev/layout')({
  component: LayoutPage,
});
