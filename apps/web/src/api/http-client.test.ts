import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUTH_SESSION_STORAGE_KEY } from '../auth/session-storage';
import { resetClientRequestId } from '../utils/client-request-id';
import { ApiError } from './api-error';
import { httpRequest, REQUEST_ID_HEADER } from './http-client';

describe('httpRequest', () => {
  afterEach(() => {
    sessionStorage.clear();
    resetClientRequestId();
    vi.restoreAllMocks();
  });

  it('joins base URL and path without a double slash', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(Response.json({ ok: true }, { status: 200 })),
    );

    await httpRequest('/incidents', {
      baseUrl: 'https://api.example.com/',
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.example.com/incidents',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('supports relative proxy base URLs', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(Response.json([], { status: 200 })),
    );

    await httpRequest('/incidents', {
      baseUrl: '/api',
      fetchImpl,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/incidents',
      expect.objectContaining({ method: 'GET' }),
    );
  });

  it('sets Content-Type only when a body is present', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json({ id: '1' }, { status: 201 })),
    );

    await httpRequest('/incidents', {
      method: 'POST',
      body: { title: 'x' },
      baseUrl: '/api',
      fetchImpl,
    });

    const postInit = fetchImpl.mock.calls[0]?.[1];
    expect(postInit).toBeDefined();
    const headers = new Headers(postInit?.headers);
    expect(headers.get('Content-Type')).toBe('application/json');

    fetchImpl.mockClear();
    fetchImpl.mockResolvedValueOnce(Response.json([], { status: 200 }));

    await httpRequest('/incidents', { baseUrl: '/api', fetchImpl });
    const getInit = fetchImpl.mock.calls[0]?.[1];
    expect(getInit).toBeDefined();
    const getHeaders = new Headers(getInit?.headers);
    expect(getHeaders.get('Content-Type')).toBeNull();
  });

  it('attaches a Bearer ID token from session storage', async () => {
    sessionStorage.setItem(
      AUTH_SESSION_STORAGE_KEY,
      JSON.stringify({
        email: 'ops@example.com',
        accessToken: 'access',
        idToken: 'id-token-value',
        refreshToken: 'refresh',
      }),
    );
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json([], { status: 200 })),
    );

    await httpRequest('/incidents', { baseUrl: '/api', fetchImpl });

    const getInit = fetchImpl.mock.calls[0]?.[1];
    expect(getInit).toBeDefined();
    const headers = new Headers(getInit?.headers);
    expect(headers.get('Authorization')).toBe('Bearer id-token-value');
  });

  it('sends a page-load x-request-id on every call', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json([], { status: 200 })),
    );

    await httpRequest('/incidents', { baseUrl: '/api', fetchImpl });
    await httpRequest('/incidents/inc-1', { baseUrl: '/api', fetchImpl });

    const first = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
    const second = new Headers(fetchImpl.mock.calls[1]?.[1]?.headers);
    const requestId = first.get(REQUEST_ID_HEADER);
    expect(requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(second.get(REQUEST_ID_HEADER)).toBe(requestId);
  });

  it('does not overwrite a caller-supplied x-request-id', async () => {
    const fetchImpl = vi.fn<typeof fetch>(() =>
      Promise.resolve(Response.json([], { status: 200 })),
    );

    await httpRequest('/incidents', {
      baseUrl: '/api',
      fetchImpl,
      headers: { [REQUEST_ID_HEADER]: 'caller-id' },
    });

    const headers = new Headers(fetchImpl.mock.calls[0]?.[1]?.headers);
    expect(headers.get(REQUEST_ID_HEADER)).toBe('caller-id');
  });

  it('passes AbortSignal through to fetch', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn(() =>
      Promise.resolve(Response.json([], { status: 200 })),
    );

    await httpRequest('/incidents', {
      baseUrl: '/api',
      fetchImpl,
      signal: controller.signal,
    });

    expect(fetchImpl).toHaveBeenCalledWith(
      '/api/incidents',
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it('maps 401 to a session-expired ApiError without looping', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        Response.json({ message: 'Unauthorized' }, { status: 401 }),
      ),
    );

    await expect(
      httpRequest('/incidents', {
        baseUrl: '/api',
        fetchImpl,
        retryOnUnauthorized: false,
      }),
    ).rejects.toMatchObject({
      status: 401,
      message: 'Your session expired. Sign in again.',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('throws a safe ApiError for 500 responses', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(new Response('Internal Server Error', { status: 500 })),
    );

    await expect(
      httpRequest('/incidents', { baseUrl: '/api', fetchImpl }),
    ).rejects.toMatchObject({
      name: 'ApiError',
      status: 500,
      message: 'Something went wrong. Please try again.',
    } satisfies Partial<ApiError>);
  });

  it('does not crash when an error body is malformed JSON', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        new Response('{not-json', {
          status: 502,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(
      httpRequest('/incidents', { baseUrl: '/api', fetchImpl }),
    ).rejects.toBeInstanceOf(ApiError);
  });

  it('throws when a success body is empty or invalid JSON', async () => {
    const fetchImpl = vi.fn(() =>
      Promise.resolve(
        new Response('not-json', {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    await expect(
      httpRequest('/incidents', { baseUrl: '/api', fetchImpl }),
    ).rejects.toMatchObject({
      status: 200,
      message: 'Received an empty or invalid API response',
    });
  });
});
