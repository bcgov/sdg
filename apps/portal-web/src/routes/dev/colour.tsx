import { createFileRoute } from '@tanstack/react-router';

import { ColourPage } from '../../components/dev/colour-page';

export const Route = createFileRoute('/dev/colour')({
  component: ColourPage,
});
