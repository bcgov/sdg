import { Module } from '@nestjs/common';

import { CodeListsConsoleController } from './code-lists.console.controller.js';

@Module({ controllers: [CodeListsConsoleController] })
export class CodeListsModule {}
