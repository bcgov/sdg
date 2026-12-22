import { Button } from '@repo/design-system/components/button';
import { ButtonGroup } from '@repo/design-system/components/button-group';
import { Link } from '@repo/design-system/components/link';
import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

import { loginHref } from '../auth/api';
import { useSignOut } from '../auth/use-sign-out';
import { AuthCard } from '../components/auth-card';

interface NotAuthorizedSearch {
  /** core-api's refusal reason (KTD15); picks the message, and an unknown one shows the no-access text. */
  reason?: string;
}

export const Route = createFileRoute('/not-authorized')({
  validateSearch: (search): NotAuthorizedSearch =>
    typeof search['reason'] === 'string' ? { reason: search['reason'] } : {},
  component: NotAuthorizedPage,
});

interface Refusal {
  readonly title: string;
  readonly lines: readonly [string, string];
}

const NO_ACCESS: Refusal = {
  title: 'You don’t have access to SDG Console',
  lines: [
    'Your account doesn’t currently have access to SDG Console.',
    'Ask an admin to grant you access, then sign in again.',
  ],
};

/** R10's two staff messages. Neither names the setting that decides them. */
const REFUSALS: ReadonlyMap<string, Refusal> = new Map<string, Refusal>([
  [
    'self-service-not-enabled',
    {
      title: 'You don’t have access to SDG Console',
      lines: [
        'Your account doesn’t have access to SDG Console yet.',
        'Contact a console admin to ask for access, then sign in again.',
      ],
    },
  ],
  [
    'console-closed',
    {
      title: 'SDG Console isn’t open right now',
      lines: ['SDG Console isn’t open to staff right now.', 'Try again later.'],
    },
  ],
]);

/**
 * Where console-api sends a refused sign-in, and where console-web goes when core-api refuses a call with an ejecting
 * reason, e.g. an admin revoked while signed in (R9, AE6) or the console closed to staff (R10, AE1). `?reason=` picks
 * the message: no access (no console role, or a reason this page doesn't know), contact a console admin
 * (`self-service-not-enabled`), or not open to staff right now (`console-closed`). After a refused sign-in console-api
 * has ended the Keycloak session and kept none; a revoked admin still has one. Sign out goes through console-api's
 * logout either way: with a session it returns Keycloak's end-session URL, without one `/`, which the signed-in
 * routes' guard sends on to the sign-in card.
 */
function NotAuthorizedPage() {
  const { reason } = Route.useSearch();
  const { title, lines } = (reason === undefined ? undefined : REFUSALS.get(reason)) ?? NO_ACCESS;
  const signOut = useSignOut();
  return (
    <AuthCard title={title}>
      <Text elementType="p">{lines[0]}</Text>
      <Text elementType="p">{lines[1]}</Text>
      <ButtonGroup>
        <Button variant="primary" onPress={signOut}>
          Sign out
        </Button>
        <Link href={loginHref('/')} isButton buttonVariant="secondary">
          Sign in with a different account
        </Link>
      </ButtonGroup>
    </AuthCard>
  );
}
