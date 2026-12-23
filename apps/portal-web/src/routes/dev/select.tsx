import { createFileRoute } from '@tanstack/react-router';

import { SelectPage } from '../../components/dev/select-page';

export const Route = createFileRoute('/dev/select')({
  component: SelectPage,
});
