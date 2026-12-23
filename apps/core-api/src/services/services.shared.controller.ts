import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';

import { OptionalSharedGuard } from '../auth/audience.guards.js';
import { InjectDatabase, type Database } from '../database/database.module.js';
import { listPublishedServices, readPublishedService } from './published-services.query.js';
import { noSuchService } from './service-changes.js';
import {
  publicServicePageSchema,
  publicServiceQuerySchema,
  serviceGuideSchema,
  serviceIdParam,
  type PublicServicePage,
  type PublicServiceQuery,
  type ServiceGuide,
} from './services.shared.schemas.js';

/** The services on the portal, the same for everyone, signed in or not (R27, R29, R30). */
@ApiTags('shared')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'A malformed or invalid token (no token is a signed-out portal visitor)' })
@ApiForbiddenResponse({ description: 'A service-account token' })
@Controller({ path: 'shared/services', version: '1' })
@UseGuards(OptionalSharedGuard)
export class ServicesSharedController {
  private readonly db: Database;

  constructor(@InjectDatabase() db: Database) {
    this.db = db;
  }

  @Get()
  @ApiOkResponse({ description: 'A page of the published services', standardSchema: publicServicePageSchema })
  @ApiBadRequestResponse({ description: 'An unknown sort or order, or a limit outside 1–100' })
  list(@Query({ schema: publicServiceQuerySchema }) query: PublicServiceQuery): Promise<PublicServicePage> {
    return listPublishedServices(this.db, query);
  }

  @Get(':serviceId')
  @ApiOkResponse({ description: 'The service’s guide', standardSchema: serviceGuideSchema })
  @ApiBadRequestResponse({ description: 'A malformed service id' })
  @ApiNotFoundResponse({
    description: 'No such service, or one that isn’t published now; the answer doesn’t say which',
  })
  async guide(@Param('serviceId', serviceIdParam) serviceId: string): Promise<ServiceGuide> {
    const guide = await readPublishedService(this.db, serviceId);
    if (!guide) throw noSuchService();
    return guide;
  }
}
