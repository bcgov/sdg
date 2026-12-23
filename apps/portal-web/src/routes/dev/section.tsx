import { createFileRoute } from '@tanstack/react-router';

import { SectionPage } from '../../components/dev/section-page';

export const Route = createFileRoute('/dev/section')({
  component: SectionPage,
});
