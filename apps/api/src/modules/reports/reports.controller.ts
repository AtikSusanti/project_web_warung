import { Controller, Get, Query } from '@nestjs/common';
import { z } from 'zod';

import { Roles } from '../../common/decorators/roles.decorator.js';
import { ReportsService } from './reports.service.js';

const dashboardQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

@Controller('reports')
@Roles('ADMIN')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  dashboard(@Query() query: unknown) {
    dashboardQuerySchema.parse(query);
    return this.reportsService.dashboard();
  }
}
