import { describe, expect, it } from 'vitest';
import { createIncident } from '../../domain/src/index.js';
import {
  decodeIncidentListToken,
  encodeIncidentListToken,
  InvalidIncidentListTokenError,
  paginateIncidentList,
} from './incident-list-page.js';

function incident(title: string, createdAt: string, id: string) {
  return {
    ...createIncident({
      title,
      source: 'demo-api',
      severity: 'high' as const,
      errorType: 'Error',
    }),
    createdAt,
    updatedAt: createdAt,
    id,
  };
}

describe('paginateIncidentList', () => {
  const newer = incident(
    'Newer',
    '2026-01-02T00:00:00.000Z',
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  );
  const older = incident(
    'Older',
    '2026-01-01T00:00:00.000Z',
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  );
  const oldest = incident(
    'Oldest',
    '2025-12-31T00:00:00.000Z',
    '99999999-9999-4999-8999-999999999999',
  );

  it('returns the first page and a token when more remain', () => {
    const page = paginateIncidentList([newer, older, oldest], { limit: 2 });

    expect(page.items).toEqual([newer, older]);
    expect(page.nextToken).toBeDefined();
    expect(
      JSON.parse(Buffer.from(page.nextToken ?? '', 'base64url').toString()),
    ).toEqual({
      v: 1,
      afterId: older.id,
    });
  });

  it('returns the next page from the token', () => {
    const first = paginateIncidentList([newer, older, oldest], { limit: 2 });
    expect(first.nextToken).toEqual(expect.any(String));
    const second = paginateIncidentList([newer, older, oldest], {
      limit: 2,
      nextToken: first.nextToken!,
    });

    expect(second.items).toEqual([oldest]);
    expect(second.nextToken).toBeUndefined();
  });

  it('omits nextToken when the page is exhaustive', () => {
    expect(
      paginateIncidentList([newer, older], { limit: 25 }).nextToken,
    ).toBeUndefined();
  });

  it('rejects a malformed token', () => {
    expect(() =>
      paginateIncidentList([newer], { nextToken: 'not-valid' }),
    ).toThrow(InvalidIncidentListTokenError);
  });
});

describe('incident list token encoding', () => {
  it('round-trips a payload', () => {
    const token = encodeIncidentListToken({ v: 1, afterId: 'inc-1' });
    expect(decodeIncidentListToken(token)).toEqual({ v: 1, afterId: 'inc-1' });
  });
});
