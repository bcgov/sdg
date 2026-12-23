import { createFileRoute } from '@tanstack/react-router';

import { DialogPage } from '../../components/dev/dialog-page';

export const Route = createFileRoute('/dev/dialog')({
  component: DialogPage,
});
