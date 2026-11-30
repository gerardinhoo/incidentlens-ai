/**
 * Browser correlation ID for API logs (US-043).
 * One UUID per page load so every SPA request shares an ID searchable in CloudWatch.
 * Format matches Fastify SAFE_REQUEST_ID_PATTERN ([A-Za-z0-9._-]+, max 128).
 */

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]+$/;

let pageRequestId: string | undefined;

export function createClientRequestId(): string {
  const id = crypto.randomUUID();
  if (!REQUEST_ID_PATTERN.test(id) || id.length === 0 || id.length > 128) {
    throw new Error('Generated request ID is not safe to send as x-request-id');
  }
  return id;
}

export function getClientRequestId(): string {
  if (pageRequestId === undefined) {
    pageRequestId = createClientRequestId();
  }
  return pageRequestId;
}

/** Test-only: start a new page-load ID. */
export function resetClientRequestId(): void {
  pageRequestId = undefined;
}
