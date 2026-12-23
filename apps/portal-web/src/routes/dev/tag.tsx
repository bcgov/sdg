import { createFileRoute } from '@tanstack/react-router';

import { TagPage } from '../../components/dev/tag-page';

export const Route = createFileRoute('/dev/tag')({
  component: TagPage,
});
