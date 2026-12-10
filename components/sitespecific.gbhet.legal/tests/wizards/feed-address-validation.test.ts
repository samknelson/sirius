import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GbhetLegalWorkersMonthlyWizard } from '../../server/plugins/wizards/engine/types/gbhet_legal_workers_monthly';
import { storage } from '../../../../server/storage/index';

const requiredAddresses = [
  ['addressLine1', 'Address 1', '123 Main St'],
  ['city', 'City', 'Boston'],
  ['state', 'State', 'MA'],
  ['postalCode', 'Postal Code', '02108'],
] as const;
const blanks = [
  ['spaces', '   '],
  ['tabs', '\t\t'],
  ['newlines', '\r\n\n'],
  ['nonbreaking spaces', '\u00a0\u00a0'],
  ['mixed whitespace', ' \t\r\n\u00a0 '],
  ['null', null],
  ['missing', undefined],
  ['empty string', ''],
] as const;
const modes = ['create', 'update'] as const;

function validRow(): Record<string, unknown> {
  return {
    ssn: '123-45-6789',
    firstName: 'Test',
    lastName: 'Worker',
    dateOfBirth: '1990-01-02',
    phoneNumber: '6175550100',
    employmentStatus: 'Active',
    numberOfHours: 160,
    ...Object.fromEntries(requiredAddresses.map(([id, , value]) => [id, value])),
  };
}

class OptionalAddressHarness extends GbhetLegalWorkersMonthlyWizard {
  protected async getEmploymentStatusOptions() {
    return [{ id: 'active', name: 'Active', code: 'active', employed: true }];
  }
}

beforeEach(() => {
  // Update mode requires an existing worker; isolate that lookup from the DB.
  vi.spyOn(storage.workers, 'getWorkerBySSN').mockResolvedValue({ id: 'worker' } as any);
  vi.spyOn(storage.workers, 'getWorkersBySSNs').mockImplementation(async ssns =>
    new Map(ssns.map(ssn => [ssn.replace(/\D/g, ''), { id: 'worker' } as any])));
});
afterEach(() => vi.restoreAllMocks());

describe.each(modes)('upload address validation in %s mode', (mode) => {
  it.each(blanks)('keeps all legal-worker address fields optional for %s', async (_label, value) => {
    const row = validRow();
    for (const field of [...requiredAddresses.map(([id]) => id), 'addressLine2']) {
      if (value === undefined) delete row[field];
      else row[field] = value;
    }
    expect(await new OptionalAddressHarness().validateRow(row, 0, mode)).toEqual([]);
  });
});