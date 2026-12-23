import { createFileRoute } from '@tanstack/react-router';

import { FormattedTextPage } from '../../components/dev/formatted-text-page';

export const Route = createFileRoute('/dev/formatted-text')({
  component: FormattedTextPage,
});
