import { createFileRoute } from '@tanstack/react-router';

import { RadioPage } from '../../components/dev/radio-page';

export const Route = createFileRoute('/dev/radio')({
  component: RadioPage,
});
