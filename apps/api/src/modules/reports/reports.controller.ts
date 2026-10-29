import { Controller, Get, Query } from '@nestjs/common';
import {
  cashFlowQuerySchema,
  hppReportQuerySchema,
  incomeStatementQuerySchema,
} from '@warung/shared';
import { z } from 'zod';

import { Roles } from '../../common/decorators/roles.decorator.js';
import { ReportsService } from './reports.service.js';

const dashboardQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

const salesReportQuerySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  groupBy: z.enum(['day', 'week', 'month', 'category', 'product', 'paymentMethod']).default('day'),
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

  @Get('sales')
  sales(@Query() query: unknown) {
    const { from, to, groupBy } = salesReportQuerySchema.parse(query);
    return this.reportsService.sales(from, to, groupBy);
  }

  @Get('hpp')
  hpp(@Query() query: unknown) {
    const { from, to, groupBy } = hppReportQuerySchema.parse(query);
    return this.reportsService.hpp(from, to, groupBy);
  }

  @Get('income-statement')
  incomeStatement(@Query() query: unknown) {
    const { from, to } = incomeStatementQuerySchema.parse(query);
    return this.reportsService.incomeStatement(from, to);
  }

  @Get('balance-sheet')
  balanceSheet() {
    return this.reportsService.balanceSheet();
  }

  @Get('cash-flow')
  cashFlow(@Query() query: unknown) {
    const { from, to } = cashFlowQuerySchema.parse(query);
    return this.reportsService.cashFlow(from, to);
  }
}
