import { createFileRoute } from '@tanstack/react-router';

import { SettingsPage } from '../../components/settings/settings-page';

export const Route = createFileRoute('/_app/settings/')({
  staticData: { title: 'Settings', description: 'Platform-wide settings for the console, the portal and the gateway.' },
  component: SettingsPage,
});
