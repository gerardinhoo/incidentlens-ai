import { afterEach, describe, expect, it } from 'vitest';
import {
  createClientRequestId,
  getClientRequestId,
  resetClientRequestId,
} from './client-request-id';

const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]+$/;

describe('client-request-id', () => {
  afterEach(() => {
    resetClientRequestId();
  });

  it('creates a UUID safe for Fastify x-request-id', () => {
    const id = createClientRequestId();
    expect(id).toMatch(SAFE_REQUEST_ID);
    expect(id.length).toBeGreaterThan(0);
    expect(id.length).toBeLessThanOrEqual(128);
    expect(id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it('reuses one ID for the page load', () => {
    expect(getClientRequestId()).toBe(getClientRequestId());
  });

  it('creates a new ID after reset', () => {
    const first = getClientRequestId();
    resetClientRequestId();
    expect(getClientRequestId()).not.toBe(first);
  });
});
