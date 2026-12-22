import type { TupleKey } from '../openfga.client.js';

/** Whether a stored tuple, or a type-bound wildcard (`user:*`), relates `user` to `object` directly. */
export type DirectLookup = (tuple: TupleKey) => boolean;

/** The objects related to `object` through `relation` (`workspace:<id>#platform` → `console:sdg`). */
export type RelatedLookup = (object: string, relation: string) => string[];

type Rule = (user: string, object: string, holds: (relation: string, object: string) => boolean) => boolean;

/** `admin from platform`: the user holds `admin` on any console the workspace is linked to. */
const fromPlatform =
  (relation: string, related: RelatedLookup): Rule =>
  (_user, object, holds) =>
    related(object, 'platform').some((platform) => holds(relation, platform));

/** `staff or admin` on the same object. */
const either =
  (...relations: string[]): Rule =>
  (_user, object, holds) =>
    relations.some((relation) => holds(relation, object));

/** `viewer but not archived`. */
const butNotArchived =
  (relation: string): Rule =>
  (_user, object, holds) =>
    holds(relation, object) && !holds('archived', object);

/**
 * The derived relations of `apps/core-api/authz/*.fga`, per type (KTD11, KTD16). A relation not listed here holds only
 * through a direct tuple. Keep in step with the model: the shared case table in `model-cases.ts` runs against both.
 */
function derivedRules(related: RelatedLookup): Record<string, Record<string, Rule>> {
  const platformAdmin = fromPlatform('admin', related);
  return {
    console: { can_access: either('admin'), can_enter: either('staff', 'admin') },
    portal: { can_access: either('user') },
    workspace: {
      admin: platformAdmin,
      editor: either('admin'),
      viewer: either('editor'),
      can_view: butNotArchived('viewer'),
      can_manage: butNotArchived('admin'),
      can_view_archived: platformAdmin,
    },
  };
}

/** Evaluates `check` as OpenFGA does for the committed model, from a direct-tuple lookup. */
export function modelCheck(direct: DirectLookup, related: RelatedLookup): (tuple: TupleKey) => boolean {
  const rules = derivedRules(related);
  const holds = (user: string, relation: string, object: string): boolean => {
    const wildcard = `${user.slice(0, user.indexOf(':'))}:*`;
    if (direct({ user, relation, object }) || direct({ user: wildcard, relation, object })) return true;
    const rule = rules[object.slice(0, object.indexOf(':'))]?.[relation];
    return rule !== undefined && rule(user, object, (r, o) => holds(user, r, o));
  };
  return ({ user, relation, object }) => holds(user, relation, object);
}
