/** Where the real-OpenFGA suite finds its services. `test/openfga/with-services.sh` sets these, or CI does. */
export interface OpenfgaTestEnv {
  /** A throwaway OpenFGA (memory datastore, preshared key), never compose's. */
  apiUrl: string;
  presharedKey: string;
  /** A Postgres login that may create and drop databases; each test gets its own migrated database. */
  databaseUrl: string;
}

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: run the suite with \`pnpm --filter core-api test:openfga\``);
  }
  return value;
}

export function openfgaTestEnv(): OpenfgaTestEnv {
  return {
    apiUrl: required('OPENFGA_TEST_URL').replace(/\/+$/, ''),
    presharedKey: required('OPENFGA_TEST_KEY'),
    databaseUrl: required('OPENFGA_TEST_DATABASE_URL'),
  };
}
