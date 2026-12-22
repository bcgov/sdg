import { Body, Controller, Get, HttpCode, Inject, NotFoundException, Param, Post, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';

import { ConsoleGuard } from '../auth/audience.guards.js';
import { RoleAssignmentsService } from '../authz/role-assignments.service.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { PeopleSearchService } from './people-search.service.js';
import { readPerson } from './person-detail.query.js';
import {
  personDetailSchema,
  peopleSearchResultSchema,
  peopleSearchSchema,
  type PeopleSearch,
  type PeopleSearchResult,
  type PersonDetail,
} from './principals.schemas.js';

/**
 * People for administrators: search, to choose whom a flag override targets or whom to grant admin (the query travels
 * in a POST body so names and emails stay out of request logs, KTD9), and one person's details and roles (R18).
 */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Not an administrator' })
@Controller({ path: 'console/people', version: '1' })
@UseGuards(ConsoleGuard)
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
