import { createFileRoute } from '@tanstack/react-router';

import { SupplementaryBlockPage } from '../../components/dev/supplementary-block-page';

export const Route = createFileRoute('/dev/supplementary-block')({
  component: SupplementaryBlockPage,
});
