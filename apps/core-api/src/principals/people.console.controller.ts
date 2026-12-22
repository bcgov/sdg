import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  ServiceUnavailableException,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';

import { PlatformGuard } from '../auth/audience.guards.js';
import { RoleAssignmentsService } from '../authz/role-assignments.service.js';
import { AUTHZ_UNAVAILABLE_MESSAGE } from '../authz/roles.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { listPeople } from './people-list.query.js';
import { PeopleSearchService } from './people-search.service.js';
import { readPerson } from './person-detail.query.js';
import {
  personDetailSchema,
  personListPageSchema,
  personListQuerySchema,
  peopleSearchResultSchema,
  peopleSearchSchema,
  type PeopleSearch,
  type PeopleSearchResult,
  type PersonDetail,
  type PersonListPage,
  type PersonListQuery,
} from './principals.schemas.js';

/**
 * People for administrators: the console's or the portal's users a page at a time (the console's Users page), search,
 * to choose whom a flag override targets (the query travels in a POST body so names and emails stay out of request
 * logs, KTD9), and one person's details and roles (R18), where console admin is granted and revoked.
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Not an administrator' })
@Controller({ path: 'console/people', version: '1' })
@UseGuards(PlatformGuard)
export class PeopleConsoleController {
  private readonly people: PeopleSearchService;
  private readonly roles: RoleAssignmentsService;
  private readonly db: Database;

  constructor(
    @Inject(PeopleSearchService) people: PeopleSearchService,
    @Inject(RoleAssignmentsService) roles: RoleAssignmentsService,
    @InjectDatabase() db: Database,
  ) {
    this.people = people;
    this.roles = roles;
    this.db = db;
  }

  @Get()
  @ApiOkResponse({
    description:
      'A page of the people who signed in to the console (`kind=console`, the default, each with `consoleAdmin`) or the portal',
    standardSchema: personListPageSchema,
  })
  @ApiBadRequestResponse({ description: 'An unknown kind, sort or order, or a limit outside 1–100' })
  @ApiServiceUnavailableResponse({ description: 'OpenFGA could not list the console admins (console list only)' })
  async list(@Query({ schema: personListQuerySchema }) query: PersonListQuery): Promise<PersonListPage> {
    if (query.kind === 'portal') return listPeople(this.db, query);
    // Fail closed: no console list without knowing who holds console admin.
    const [holders, page] = await Promise.all([this.roles.holders('console-admin'), listPeople(this.db, query)]);
    if (holders.status !== 'ok') throw new ServiceUnavailableException(AUTHZ_UNAVAILABLE_MESSAGE);
    const admins = new Set(holders.principalIds);
    for (const item of page.items) item.consoleAdmin = admins.has(item.principalId);
    return page;
  }

  @Post('search')
  @HttpCode(200)
  @ApiOkResponse({
    description: 'People who signed in to an app in the audience, by name, at most 20',
    standardSchema: peopleSearchResultSchema,
  })
  @ApiBadRequestResponse({ description: 'A query under 2 characters once trimmed, or an unknown audience' })
  search(@Body({ schema: peopleSearchSchema }) body: PeopleSearch): Promise<PeopleSearchResult> {
    return this.people.search(body);
  }

  @Get(':principalId')
  @ApiOkResponse({
    description: 'The person, their latest sign-ins and the roles they hold now (`unavailable` when OpenFGA is down)',
    standardSchema: personDetailSchema,
  })
  @ApiBadRequestResponse({ description: 'A malformed principal id' })
  @ApiNotFoundResponse({ description: 'No such principal' })
  async detail(@Param('principalId', { schema: z.uuid() }) principalId: string): Promise<PersonDetail> {
    const [person, roles] = await Promise.all([readPerson(this.db, principalId), this.roles.rolesOf(principalId)]);
    if (person === undefined) throw new NotFoundException('No such principal');
    return { ...person, roles: roles.status === 'ok' ? { status: 'ok', held: roles.roles } : roles };
  }
}
