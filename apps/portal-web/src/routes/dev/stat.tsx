import { createFileRoute } from '@tanstack/react-router';

import { PlaceholderPage } from '../../components/dev/placeholder-page';

export const Route = createFileRoute('/dev/stat')({
  component: StatPage,
});

function StatPage() {
  return <PlaceholderPage to="/dev/stat" />;
}
