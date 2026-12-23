import { createFileRoute } from '@tanstack/react-router';

import { CardPage } from '../../components/dev/card-page';

export const Route = createFileRoute('/dev/card')({
  component: CardPage,
});
