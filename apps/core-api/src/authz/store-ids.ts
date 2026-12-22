import { openfgaStore, type Database } from '@repo/database';

/** Injection token for the store and model ids core-api uses, loaded once at start (null when not set up yet). */
export const OPENFGA_STORE_IDS: unique symbol = Symbol('OPENFGA_STORE_IDS');

/** The OpenFGA store and authorization model `authz-setup` recorded in `core.openfga_store`. */
export interface StoreIds {
  storeId: string;
  modelId: string;
}

/** Reads the one `core.openfga_store` row; null when `authz-setup` has not run yet. */
export async function loadStoreIds(db: Database): Promise<StoreIds | null> {
  const [row] = await db
    .select({ storeId: openfgaStore.storeId, modelId: openfgaStore.modelId })
    .from(openfgaStore)
    .limit(1);
  return row ?? null;
}
