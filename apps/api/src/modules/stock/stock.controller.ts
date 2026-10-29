import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import {
  type InventoryCutoverActivateInput,
  inventoryCutoverActivateInputSchema,
  type StockAdjustmentInput,
  stockAdjustmentInputSchema,
  type StockMovementQuery,
  stockMovementQuerySchema,
  type StockOpnameInput,
  stockOpnameInputSchema,
} from '@warung/shared';

import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { Roles } from '../../common/decorators/roles.decorator.js';
import type { JwtPayload } from '../../common/jwt-payload.js';
import { StockService } from './services/stock.service.js';

function parseAdjustmentInput(body: unknown): StockAdjustmentInput {
  const parsed = stockAdjustmentInputSchema.safeParse(body ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Data penyesuaian stok tidak valid',
      details: {
        body: parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
        ),
      },
    });
  }
  return parsed.data;
}

function parseOpnameInput(body: unknown): StockOpnameInput {
  const parsed = stockOpnameInputSchema.safeParse(body ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Data stock opname tidak valid',
      details: {
        body: parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
        ),
      },
    });
  }
  return parsed.data;
}

function parseCutoverInput(body: unknown): InventoryCutoverActivateInput {
  const parsed = inventoryCutoverActivateInputSchema.safeParse(body ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Data cutover HPP tidak valid',
      details: {
        body: parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'body'}: ${issue.message}`,
        ),
      },
    });
  }
  return parsed.data;
}

function parseMovementQuery(query: unknown): StockMovementQuery {
  const parsed = stockMovementQuerySchema.safeParse(query ?? {});
  if (!parsed.success) {
    throw new BadRequestException({
      code: 'VALIDATION_FAILED',
      message: 'Query pergerakan stok tidak valid',
      details: {
        query: parsed.error.issues.map(
          (issue) => `${issue.path.join('.') || 'query'}: ${issue.message}`,
        ),
      },
    });
  }
  return parsed.data;
}

@Controller('stock')
@Roles('ADMIN')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get('movements')
  findMovements(@Query() query: unknown) {
    return this.stockService.findMovements(parseMovementQuery(query));
  }

  @Post('adjustments')
  @HttpCode(HttpStatus.CREATED)
  adjust(@Body() body: unknown, @CurrentUser() user: JwtPayload) {
    return this.stockService.adjust(parseAdjustmentInput(body), user.sub);
  }

  @Post('opname')
  @HttpCode(HttpStatus.CREATED)
  opname(@Body() body: unknown, @CurrentUser() user: JwtPayload) {
    return this.stockService.opname(parseOpnameInput(body), user.sub);
  }

  @Get('cutover')
  getCutover() {
    return this.stockService.getCutoverPreview();
  }

  @Get('cutover/status')
  getCutoverStatus() {
    return this.stockService.getCutoverStatus();
  }

  @Post('cutover/activate')
  @HttpCode(HttpStatus.OK)
  activateCutover(@Body() body: unknown, @CurrentUser() user: JwtPayload) {
    return this.stockService.activateCutover(parseCutoverInput(body), user.sub);
  }
}
