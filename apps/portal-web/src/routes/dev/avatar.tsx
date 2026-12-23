import { createFileRoute } from '@tanstack/react-router';

import { AvatarPage } from '../../components/dev/avatar-page';

export const Route = createFileRoute('/dev/avatar')({
  component: AvatarPage,
});
