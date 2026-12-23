import { createFileRoute } from '@tanstack/react-router';

import { TypographyPage } from '../../components/dev/typography-page';

export const Route = createFileRoute('/dev/typography')({
  component: TypographyPage,
});
