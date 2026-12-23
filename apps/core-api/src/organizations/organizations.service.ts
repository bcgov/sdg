import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { organizations, type Organization } from '@repo/database';
import { eq, sql } from 'drizzle-orm';

import { lockRoleChange, type Transaction } from '../authz/role-locks.js';
import { isRetired, NOT_IN_LIST } from '../code-lists/code-list.js';
import { CODE_LISTS } from '../code-lists/code-lists.js';
import { isUniqueViolation } from '../common/unique-violation.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { listOrganizations, readOrganization } from './organization-views.js';
import type {
  CreateOrganizationBody,
  EditOrganizationBody,
  OrganizationListQuery,
  OrganizationPage,
  OrganizationView,
} from './organizations.schemas.js';

/** One lock for every change: a parent is checked against the whole tree, so two edits at once could form a cycle. */
const ORGANIZATIONS_LOCK = 'core-api:organizations';
const NAME_INDEX = 'organizations_name_lower_key';
const NAME_TAKEN = 'An organization with this name already exists';

const PARENT_REFUSALS = {
  'parent-not-found': 'There is no such parent organization',
  'parent-cycle': 'An organization can’t be part of itself or of one below it',
  'parent-retired': 'A retired organization can’t be chosen as a parent',
} as const;

/** 400 with a field error under the request's name for the field. */
const invalid = (field: keyof EditOrganizationBody, reason: string, message: string) =>
  new BadRequestException({ statusCode: 400, error: 'Bad Request', message, reason, fields: { [field]: message } });

const parentRefused = (reason: keyof typeof PARENT_REFUSALS) =>
  invalid('subOrganizationOf', reason, PARENT_REFUSALS[reason]);

const nameTaken = () =>
  new ConflictException({
    statusCode: 409,
    error: 'Conflict',
    message: NAME_TAKEN,
    reason: 'name-taken',
    fields: { prefLabel: NAME_TAKEN },
  });

/** The columns for a request's optional fields: undefined leaves one as it is, null clears it. */
function optionalColumns(body: EditOrganizationBody) {
  const contact = body.contactPoint === null ? { telephone: null, email: null, contactPage: null } : body.contactPoint;
  return {
    alternativeNames: body.altLabel,
    type: body.classification,
    parentId: body.subOrganizationOf,
    description: body.description,
    homepage: body.homepage,
    telephone: contact?.telephone,
    email: contact?.email,
    contactPage: contact?.contactPage,
  };
}

/** A code retired since it was saved can stay, but can't be chosen anew (KTD4). */
function refuseNewlyRetired(current: Organization, { spatial, classification }: EditOrganizationBody): void {
  if (spatial && spatial !== current.spatial && isRetired(CODE_LISTS.regions, spatial)) {
    throw invalid('spatial', 'code-retired', NOT_IN_LIST);
  }
  if (classification && classification !== current.type && isRetired(CODE_LISTS.organizationTypes, classification)) {
    throw invalid('classification', 'code-retired', NOT_IN_LIST);
  }
}

/** Organizations: list, read, create, edit, retire and restore (R4, R5). None is ever deleted. */
@Injectable()
export class OrganizationsService {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  list(query: OrganizationListQuery): Promise<OrganizationPage> {
    return listOrganizations(this.db, query);
  }

  detail(organizationId: string): Promise<OrganizationView> {
    return this.required(this.db, organizationId);
  }

  create(body: CreateOrganizationBody): Promise<OrganizationView> {
    return this.change(async (tx) => {
      if (body.subOrganizationOf) await this.checkParent(tx, body.subOrganizationOf);
      const [row] = await tx
        .insert(organizations)
        .values({ ...optionalColumns(body), name: body.prefLabel, spatial: body.spatial })
        .returning({ id: organizations.id });
      if (!row) throw new Error('Inserting the organization returned nothing');
      return row.id;
    });
  }

  /** Changes the fields sent. A parent retired since it was chosen can stay, like a retired code. */
  edit(organizationId: string, body: EditOrganizationBody): Promise<OrganizationView> {
    return this.change(async (tx) => {
      const current = await this.row(tx, organizationId);
      refuseNewlyRetired(current, body);
      const parentId = body.subOrganizationOf;
      if (parentId && parentId !== current.parentId) await this.checkParent(tx, parentId, organizationId);
      await tx
        .update(organizations)
        .set({ ...optionalColumns(body), name: body.prefLabel, spatial: body.spatial })
        .where(eq(organizations.id, organizationId));
      return organizationId;
    });
  }

  /** Retires or restores the organization; asking for the state it already has changes nothing. */
  setRetired(organizationId: string, retired: boolean): Promise<OrganizationView> {
    return this.change(async (tx) => {
      const current = await this.row(tx, organizationId);
      if ((current.retiredAt !== null) !== retired) {
        await tx
          .update(organizations)
          .set({ retiredAt: retired ? new Date() : null })
          .where(eq(organizations.id, organizationId));
      }
      return organizationId;
    });
  }

  /** Runs a write under the lock, then reads back the organization it names. */
  private async change(write: (tx: Transaction) => Promise<string>): Promise<OrganizationView> {
    try {
      return await this.db.transaction(async (tx) => {
        await lockRoleChange(tx, ORGANIZATIONS_LOCK);
        return this.required(tx, await write(tx));
      });
    } catch (error) {
      if (isUniqueViolation(error, NAME_INDEX)) throw nameTaken();
      throw error;
    }
  }

  /** Refuses a parent that doesn't exist, is `organizationId` or sits below it, or is retired. */
  private async checkParent(tx: Transaction, parentId: string, organizationId?: string): Promise<void> {
    const [parent] = await tx.select().from(organizations).where(eq(organizations.id, parentId));
    if (!parent) throw parentRefused('parent-not-found');
    if (organizationId !== undefined) {
      const { rows } = await tx.execute(sql`
        with recursive above(id, parent_id) as (
          select id, parent_id from ${organizations} where id = ${parentId}
          union
          select o.id, o.parent_id from ${organizations} o join above on o.id = above.parent_id
        )
        select 1 from above where id = ${organizationId}`);
      if (rows.length > 0) throw parentRefused('parent-cycle');
    }
    if (parent.retiredAt !== null) throw parentRefused('parent-retired');
  }

  private async row(tx: Transaction, organizationId: string): Promise<Organization> {
    const [row] = await tx.select().from(organizations).where(eq(organizations.id, organizationId));
    if (!row) throw new NotFoundException('No such organization');
    return row;
  }

  private async required(db: Pick<Database, 'select'>, organizationId: string): Promise<OrganizationView> {
    const view = await readOrganization(db, organizationId);
    if (!view) throw new NotFoundException('No such organization');
    return view;
  }
}
