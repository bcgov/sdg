import { createFileRoute } from '@tanstack/react-router';

import { SettingsPage } from '../../components/settings/settings-page';

export const Route = createFileRoute('/_app/settings/')({
  staticData: { title: 'Settings' },
  component: SettingsPage,
});
