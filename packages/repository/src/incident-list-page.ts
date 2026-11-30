import type { Incident } from '../../domain/src/index.js';

export const DEFAULT_INCIDENT_LIST_LIMIT = 25;
export const MAX_INCIDENT_LIST_LIMIT = 100;

export type FindPageOptions = {
  limit?: number;
  nextToken?: string;
};

export type IncidentListPage = {
  items: Incident[];
  nextToken?: string;
};

export class InvalidIncidentListTokenError extends Error {
  constructor() {
    super('Invalid list page token');
    this.name = 'InvalidIncidentListTokenError';
  }
}

export function isInvalidIncidentListTokenError(
  error: unknown,
): error is InvalidIncidentListTokenError {
  return error instanceof InvalidIncidentListTokenError;
}

export function encodeIncidentListToken(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeIncidentListToken(token: string): unknown {
  if (token.length === 0 || token.length > 8192) {
    throw new InvalidIncidentListTokenError();
  }

  try {
    const json = Buffer.from(token, 'base64url').toString('utf8');
    return JSON.parse(json) as unknown;
  } catch {
    throw new InvalidIncidentListTokenError();
  }
}

/**
 * Slice a newest-first list using an opaque after-id token (memory / tests).
 */
export function paginateIncidentList(
  sortedNewestFirst: Incident[],
  options: FindPageOptions = {},
): IncidentListPage {
  const limit = options.limit ?? DEFAULT_INCIDENT_LIST_LIMIT;
  let start = 0;

  if (options.nextToken !== undefined) {
    const payload = decodeIncidentListToken(options.nextToken);
    const afterId = memoryAfterId(payload);
    const index = sortedNewestFirst.findIndex(
      (incident) => incident.id === afterId,
    );
    if (index === -1) {
      return { items: [] };
    }
    start = index + 1;
  }

  const items = sortedNewestFirst
    .slice(start, start + limit)
    .map((incident) => incident);
  const last = items[items.length - 1];
  if (last === undefined || start + items.length >= sortedNewestFirst.length) {
    return { items };
  }

  return {
    items,
    nextToken: encodeIncidentListToken({ v: 1, afterId: last.id }),
  };
}

function memoryAfterId(payload: unknown): string {
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('v' in payload) ||
    payload.v !== 1 ||
    !('afterId' in payload) ||
    typeof payload.afterId !== 'string' ||
    payload.afterId.length === 0
  ) {
    throw new InvalidIncidentListTokenError();
  }

  return payload.afterId;
}
