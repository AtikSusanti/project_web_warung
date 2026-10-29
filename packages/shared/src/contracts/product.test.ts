import { describe, expect, it } from 'vitest';

import { stockOpnameResultSchema } from './product.js';

const base = {
  sessionId: '11111111-1111-4111-8111-111111111111',
  countedLines: 3,
  adjustedLines: 2,
  unchangedLines: 1,
  totalIn: 0,
  totalOut: 0,
  messages: [],
};

describe('stockOpnameResultSchema', () => {
  it('menerima total kuantitas nol', () => {
    expect(stockOpnameResultSchema.safeParse(base).success).toBe(true);
  });

  it('menerima total kuantitas positif', () => {
    const result = stockOpnameResultSchema.safeParse({
      ...base,
      totalIn: 12,
      totalOut: 3,
    });

    expect(result.success).toBe(true);
  });

  it.each(['totalIn', 'totalOut'] as const)('menolak %s negatif', (field) => {
    const result = stockOpnameResultSchema.safeParse({ ...base, [field]: -1 });

    expect(result.success).toBe(false);
  });
});
