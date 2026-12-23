import { Controller, Get, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { z } from 'zod';

import { ConsoleGuard } from '../auth/audience.guards.js';
import { codeEntrySchema } from './code-list.js';
import { CODE_LISTS } from './code-lists.js';

const listSchema = z.array(codeEntrySchema);
const codeListsSchema = z.object({
  regions: listSchema,
  audiences: listSchema,
  accessTypes: listSchema,
  eligibilityTypes: listSchema,
  documentTypes: listSchema,
  resultTypes: listSchema,
  events: listSchema,
  organizationTypes: listSchema,
} satisfies Record<keyof typeof CODE_LISTS, typeof listSchema>);

/** The B.C. lists the console's forms choose from (R3), so console-web keeps no copy of them (KTD4). */
@ApiTags('console')
@ApiBearerAuth()
@ApiUnauthorizedResponse({ description: 'Missing or invalid token' })
@ApiForbiddenResponse({ description: 'Refused by the console gate' })
@ApiServiceUnavailableResponse({ description: 'OpenFGA could not answer' })
@Controller({ path: 'console/code-lists', version: '1' })
export class CodeListsConsoleController {
  @Get()
  @UseGuards(ConsoleGuard)
  @ApiOkResponse({
    description: 'Every list with its labels, retired entries included',
    standardSchema: codeListsSchema,
  })
  list(): typeof CODE_LISTS {
    return CODE_LISTS;
  }
}
