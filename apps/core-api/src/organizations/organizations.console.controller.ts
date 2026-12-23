import { Body, Controller, Get, HttpCode, Inject, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { ConsoleGuard, PlatformGuard } from '../auth/audience.guards.js';
import {
  createOrganizationBodySchema,
  editOrganizationBodySchema,
  organizationIdParam,
  organizationListQuerySchema,
  organizationPageSchema,
  organizationSchema,
  type CreateOrganizationBody,
  type EditOrganizationBody,
  type OrganizationListQuery,
  type OrganizationPage,
  type OrganizationView,
} from './organizations.schemas.js';
import { OrganizationsService } from './organizations.service.js';

/** Organizations: all console staff read them, to name them on services; console admins change them (R4, R5). */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({
  description: 'Refused by the console gate, or a change by someone not a console admin (`platform-admin-required`)',
})
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/organizations', version: '1' })
export class OrganizationsConsoleController {
  private readonly organizations: OrganizationsService;

  constructor(@Inject(OrganizationsService) organizations: OrganizationsService) {
    this.organizations = organizations;
  }

  @Get()
  @UseGuards(ConsoleGuard)
  @ApiOkResponse({
    description: 'A page of organizations, retired ones left out unless asked for',
    standardSchema: organizationPageSchema,
  })
  @ApiBadRequestResponse({ description: 'An unknown sort, order, type or `retired` value, or a limit outside 1–100' })
  list(@Query({ schema: organizationListQuerySchema }) query: OrganizationListQuery): Promise<OrganizationPage> {
    return this.organizations.list(query);
  }

  @Post()
  @UseGuards(PlatformGuard)
  @ApiCreatedResponse({ description: 'The organization', standardSchema: organizationSchema })
  @ApiBadRequestResponse({
    description:
      'A missing name or region, an invalid field, or a parent refused (`parent-not-found`, `parent-retired`), with a `subOrganizationOf` field error',
  })
  @ApiConflictResponse({ description: '`name-taken`, with a `prefLabel` field error' })
  create(@Body({ schema: createOrganizationBodySchema }) body: CreateOrganizationBody): Promise<OrganizationView> {
    return this.organizations.create(body);
  }

  @Get(':organizationId')
  @UseGuards(ConsoleGuard)
  @ApiOkResponse({ description: 'The organization, retired or not', standardSchema: organizationSchema })
  @ApiNotFoundResponse({ description: 'No such organization' })
  detail(@Param('organizationId', organizationIdParam) organizationId: string): Promise<OrganizationView> {
    return this.organizations.detail(organizationId);
  }

  @Patch(':organizationId')
  @UseGuards(PlatformGuard)
  @ApiOkResponse({ description: 'The organization after the edit', standardSchema: organizationSchema })
  @ApiBadRequestResponse({
    description:
      'No field to change, an invalid field, a newly chosen retired code (`code-retired`), or a parent refused (`parent-cycle`, `parent-not-found`, `parent-retired`), the last two kinds with a field error',
  })
  @ApiNotFoundResponse({ description: 'No such organization' })
  @ApiConflictResponse({ description: '`name-taken`, with a `prefLabel` field error' })
  edit(
    @Param('organizationId', organizationIdParam) organizationId: string,
    @Body({ schema: editOrganizationBodySchema }) body: EditOrganizationBody,
  ): Promise<OrganizationView> {
    return this.organizations.edit(organizationId, body);
  }

  @Post(':organizationId/retire')
  @UseGuards(PlatformGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The organization, retired', standardSchema: organizationSchema })
  @ApiNotFoundResponse({ description: 'No such organization' })
  retire(@Param('organizationId', organizationIdParam) organizationId: string): Promise<OrganizationView> {
    return this.organizations.setRetired(organizationId, true);
  }

  @Post(':organizationId/restore')
  @UseGuards(PlatformGuard)
  @HttpCode(200)
  @ApiOkResponse({ description: 'The organization, no longer retired', standardSchema: organizationSchema })
  @ApiNotFoundResponse({ description: 'No such organization' })
  restore(@Param('organizationId', organizationIdParam) organizationId: string): Promise<OrganizationView> {
    return this.organizations.setRetired(organizationId, false);
  }
}
