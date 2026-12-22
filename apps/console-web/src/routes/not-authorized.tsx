import { Button } from '@repo/design-system/components/button';
import { ButtonGroup } from '@repo/design-system/components/button-group';
import { Link } from '@repo/design-system/components/link';
import { Text } from '@repo/design-system/components/text';
import { createFileRoute } from '@tanstack/react-router';

import { loginHref } from '../auth/api';
import { useSignOut } from '../auth/use-sign-out';
import { AuthCard } from '../components/auth-card';

export const Route = createFileRoute('/not-authorized')({
  component: NotAuthorizedPage,
});

/**
 * Where console-api sends a refused sign-in (no console admin in OpenFGA), and where console-web goes when core-api
 * refuses a call for lacking console admin, e.g. an admin revoked while signed in (R9, AE6). After a refused sign-in
 * console-api has ended the Keycloak session and kept none; a revoked admin still has one. Sign out goes through
 * console-api's logout either way: with a session it returns Keycloak's end-session URL, without one `/`, which the
 * signed-in routes' guard sends on to the sign-in card.
 */
function NotAuthorizedPage() {
  const signOut = useSignOut();
  return (
    <AuthCard title="You don’t have access to SDG Console">
      <Text elementType="p">Your account doesn’t currently have access to SDG Console.</Text>
      <Text elementType="p">
        If you just tried to sign in, the attempt was recorded, so a console admin can find your account. Ask a console
        admin to grant you access, then sign in again.
      </Text>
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
