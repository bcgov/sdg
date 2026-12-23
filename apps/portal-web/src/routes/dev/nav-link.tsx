import { createFileRoute } from '@tanstack/react-router';

import { NavLinkPage } from '../../components/dev/nav-link-page';

export const Route = createFileRoute('/dev/nav-link')({
  component: NavLinkPage,
});
