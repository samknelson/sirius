import { describe, expect, it } from 'vitest';

import { FeedWizard } from '../../server/plugins/wizards/engine/feed';
import { BtuDuesAllocationWizard } from '../../server/plugins/wizards/engine/types/btu_dues_allocation';

class SharedDateParserHarness extends FeedWizard {
  name = 'shared-date-parser-harness';
  displayName = 'Shared date parser harness';
  description = 'Exercises shared strict date behavior';

  parse(value: unknown): string | null {
    return this.parseDate(value);
  }
}

describe('shared feed date validation', () => {
  const parser = new SharedDateParserHarness();

  it.each([
    ['2/30/2024'],
    ['02-29-2023'],
    ['2023/13/01'],
    ['2023-02-29'],
  ])('rejects impossible four-digit calendar date %s', (value) => {
    expect(() => parser.parse(value)).toThrow(`Invalid calendar date: ${value}`);
  });

  it.each([
    ['2/29/2024', '2024-02-29'],
    ['02-28-2023', '2023-02-28'],
    ['2024/02/29', '2024-02-29'],
    ['2024-02-29', '2024-02-29'],
    [33201, '1990-11-24'],
  ])('continues to normalize supported value %s', (value, expected) => {
    expect(parser.parse(value)).toBe(expected);
  });

  it.each([
    [1, '1900-01-01'],
    ['1', '1900-01-01'],
    [59, '1900-02-28'],
    [61, '1900-03-01'],
    [29235, '1980-01-15'],
    [45000, '2023-03-15'],
    ['45000', '2023-03-15'],
  ])('parses Excel serial date %s to exact calendar date %s', (serial, expected) => {
    expect(parser.parse(serial)).toBe(expected);
  });

  it.each([60, '60', 60.5])('rejects Excel serial %s (nonexistent 1900-02-29)', (serial) => {
    expect(() => parser.parse(serial)).toThrow(`Invalid calendar date: ${serial}`);
  });

  it('keeps two-digit years unsupported by the shared parser', () => {
    expect(() => parser.parse('11/24/90')).toThrow(/Invalid date format/);
  });

  it.each([
    [
      'BTU dues short year',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2/29/24' },
      'date',
    ],
    [
      'BTU dues timestamp suffix',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2/29/2024 10:30 AM' },
      'date',
    ],
    [
      'BTU dues ISO timestamp',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2024-02-29T10:30:00Z' },
      'date',
    ],
    [
      'BTU dues extended Excel serial',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: 80000 },
      'date',
    ],
  ])('preserves established %s support', async (_label, wizard, row, field) => {
    const errors = await wizard.validateRow(row, 0, 'create');
    expect(errors.some((error) => error.field === field)).toBe(false);
  });

  it.each([
    [
      'BTU dues allocation',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2/30/24' },
      'date',
    ],
    [
      'BTU dues dash date',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2-30-2024' },
      'date',
    ],
    [
      'BTU dues timestamp date',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2/30/2024 10:30' },
      'date',
    ],
    [
      'BTU dues malformed ISO timestamp',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2024-02-29Tgarbage' },
      'date',
    ],
    [
      'BTU dues impossible clock time',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2/29/2024 99:99' },
      'date',
    ],
    [
      'BTU dues impossible ISO hour',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2024-02-29T24:00:00Z' },
      'date',
    ],
    [
      'BTU dues impossible ISO second',
      new BtuDuesAllocationWizard(),
      { bpsEmployeeId: '123', amount: 10, date: '2024-02-29T23:59:60Z' },
      'date',
    ],
  ])('rejects an impossible date in the %s feed', async (_label, wizard, row, field) => {
    const errors = await wizard.validateRow(row, 0, 'create');
    expect(errors.some((error) =>
      error.field === field && error.message.includes('Invalid calendar date'),
    )).toBe(true);
  });
});