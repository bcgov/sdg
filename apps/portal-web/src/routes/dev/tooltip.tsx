import { createFileRoute } from '@tanstack/react-router';

import { TooltipPage } from '../../components/dev/tooltip-page';

export const Route = createFileRoute('/dev/tooltip')({
  component: TooltipPage,
});
