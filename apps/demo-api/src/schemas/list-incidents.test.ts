import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { listIncidentsSchema } from './list-incidents.js';

const app = Fastify({ logger: false });
app.get('/incidents', { schema: listIncidentsSchema }, () => ({
  items: [],
}));

describe('listIncidentsSchema', () => {
  beforeAll(async () => {
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  it('accepts a numeric limit and nextToken', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/incidents?limit=25&nextToken=abc',
    });
    expect(response.statusCode).toBe(200);
  });

  it('rejects a non-numeric limit', async () => {
    const response = await app.inject({
      method: 'GET',
      url: '/incidents?limit=all',
    });
    expect(response.statusCode).toBe(400);
  });
});
