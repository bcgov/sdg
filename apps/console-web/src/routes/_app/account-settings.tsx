import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

export const Route = createFileRoute('/_app/account-settings')({
  staticData: { title: 'Account settings', description: 'Your own preferences for SDG Console.' },
  component: AccountSettingsPage,
});

function AccountSettingsPage() {
  return <Text elementType="p">There are no account settings to change yet.</Text>;
}
