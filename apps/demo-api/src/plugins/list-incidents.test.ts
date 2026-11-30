import { afterAll, describe, expect, it, vi } from 'vitest';

import {
  createIncident,
  type Incident,
} from '../../../../packages/domain/src/index.js';
import {
  MemoryIncidentRepository,
  type IncidentRepository,
} from '../../../../packages/repository/src/index.js';
import { buildApp } from '../app.js';

const validMinimal = {
  title: 'API down',
  source: 'demo-api',
  severity: 'high',
  errorType: 'TimeoutError',
} as const;

describe('GET /incidents', () => {
  describe('with MemoryIncidentRepository', () => {
    const incidentRepository = new MemoryIncidentRepository();
    const appPromise = buildApp({
      logger: false,
      incidentRepository,
    });

    afterAll(async () => {
      const app = await appPromise;
      await app.close();
    });

    it('returns 200 and an empty array when no incidents exist', async () => {
      const emptyRepository = new MemoryIncidentRepository();
      const app = await buildApp({
        logger: false,
        incidentRepository: emptyRepository,
      });

      try {
        const response = await app.inject({
          method: 'GET',
          url: '/incidents',
        });

        expect(response.statusCode).toBe(200);
        expect(response.headers['content-type']).toMatch(/application\/json/);
        expect(response.json<{ items: Incident[] }>()).toEqual({ items: [] });
      } finally {
        await app.close();
      }
    });

    it('returns one stored incident', async () => {
      const app = await appPromise;
      const stored = createIncident({
        title: 'Single incident',
        source: 'demo-api',
        severity: 'medium',
        errorType: 'Error',
      });
      await incidentRepository.save(stored);

      const response = await app.inject({
        method: 'GET',
        url: '/incidents',
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toMatch(/application\/json/);
      expect(response.json<{ items: Incident[] }>().items).toEqual(
        expect.arrayContaining([stored]),
      );
    });

    it('returns multiple incidents newest createdAt first', async () => {
      const repository = new MemoryIncidentRepository();
      const app = await buildApp({
        logger: false,
        incidentRepository: repository,
      });

      try {
        const older = {
          ...createIncident({
            title: 'Older',
            source: 'demo-api',
            severity: 'low',
            errorType: 'Error',
          }),
          createdAt: '2026-01-01T10:00:00.000Z',
          updatedAt: '2026-01-01T10:00:00.000Z',
          id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        };
        const newer = {
          ...createIncident({
            title: 'Newer',
            source: 'demo-api',
            severity: 'high',
            errorType: 'Error',
          }),
          createdAt: '2026-01-02T10:00:00.000Z',
          updatedAt: '2026-01-02T10:00:00.000Z',
          id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        };

        await repository.save(older);
        await repository.save(newer);

        const response = await app.inject({
          method: 'GET',
          url: '/incidents',
        });

        expect(response.statusCode).toBe(200);
        expect(response.json<{ items: Incident[] }>().items).toEqual([
          newer,
          older,
        ]);
      } finally {
        await app.close();
      }
    });

    it('lists incidents created via POST on the same app/repository', async () => {
      const repository = new MemoryIncidentRepository();
      const app = await buildApp({
        logger: false,
        incidentRepository: repository,
      });

      try {
        const first = await app.inject({
          method: 'POST',
          url: '/incidents',
          headers: { 'content-type': 'application/json' },
          payload: JSON.stringify({
            ...validMinimal,
            title: 'First created',
          }),
        });
        const second = await app.inject({
          method: 'POST',
          url: '/incidents',
          headers: { 'content-type': 'application/json' },
          payload: JSON.stringify({
            ...validMinimal,
            title: 'Second created',
          }),
        });

        expect(first.statusCode).toBe(201);
        expect(second.statusCode).toBe(201);

        const createdFirst = first.json<Incident>();
        const createdSecond = second.json<Incident>();

        const listResponse = await app.inject({
          method: 'GET',
          url: '/incidents',
        });

        expect(listResponse.statusCode).toBe(200);
        expect(listResponse.headers['content-type']).toMatch(
          /application\/json/,
        );
        expect(listResponse.json<{ items: Incident[] }>().items).toEqual(
          await repository.findAll(),
        );
        expect(
          listResponse
            .json<{ items: Incident[] }>()
            .items.map((incident) => incident.id),
        ).toEqual(expect.arrayContaining([createdFirst.id, createdSecond.id]));
      } finally {
        await app.close();
      }
    });

    it('pages with limit and nextToken', async () => {
      const repository = new MemoryIncidentRepository();
      const app = await buildApp({
        logger: false,
        incidentRepository: repository,
      });

      try {
        const items = ['a', 'b', 'c'].map((id, index) => ({
          ...createIncident({
            title: `Incident ${id}`,
            source: 'demo-api',
            severity: 'low' as const,
            errorType: 'Error',
          }),
          createdAt: `2026-01-0${3 - index}T00:00:00.000Z`,
          updatedAt: `2026-01-0${3 - index}T00:00:00.000Z`,
          id: `${id}${id}${id}${id}${id}${id}${id}${id}-${id}${id}${id}${id}-4${id}${id}${id}-8${id}${id}${id}-${id}${id}${id}${id}${id}${id}${id}${id}${id}${id}${id}${id}`,
        }));
        for (const item of items) {
          await repository.save(item);
        }

        const first = await app.inject({
          method: 'GET',
          url: '/incidents?limit=2',
        });
        const firstBody = first.json<{
          items: Incident[];
          nextToken?: string;
        }>();
        expect(first.statusCode).toBe(200);
        expect(firstBody.items).toHaveLength(2);
        expect(firstBody.nextToken).toEqual(expect.any(String));

        const second = await app.inject({
          method: 'GET',
          url: `/incidents?limit=2&nextToken=${encodeURIComponent(firstBody.nextToken ?? '')}`,
        });
        const secondBody = second.json<{
          items: Incident[];
          nextToken?: string;
        }>();
        expect(second.statusCode).toBe(200);
        expect(secondBody.items).toHaveLength(1);
        expect(secondBody.nextToken).toBeUndefined();
        expect(secondBody.items[0]?.id).not.toBe(firstBody.items[0]?.id);
      } finally {
        await app.close();
      }
    });

    it('rejects an invalid nextToken with 400', async () => {
      const app = await buildApp({
        logger: false,
        incidentRepository: new MemoryIncidentRepository(),
      });

      try {
        const response = await app.inject({
          method: 'GET',
          url: '/incidents?nextToken=not-a-token',
        });
        expect(response.statusCode).toBe(400);
      } finally {
        await app.close();
      }
    });
  });

  describe('with an injected repository', () => {
    it('invokes repository.findPage', async () => {
      const findPage = vi.fn(() => Promise.resolve({ items: [] }));
      const repository: IncidentRepository = {
        save: vi.fn(),
        saveIfAbsent: vi.fn(() => Promise.resolve('created' as const)),
        findById: vi.fn(),
        findAll: vi.fn(),
        findPage,
      };

      const app = await buildApp({
        logger: false,
        incidentRepository: repository,
      });

      try {
        const response = await app.inject({
          method: 'GET',
          url: '/incidents',
        });

        expect(findPage).toHaveBeenCalledTimes(1);
        expect(findPage).toHaveBeenCalledWith({ limit: 25 });
        expect(response.statusCode).toBe(200);
        expect(response.json<{ items: Incident[] }>()).toEqual({ items: [] });
      } finally {
        await app.close();
      }
    });

    it('does not convert repository failures into an empty array', async () => {
      const repository: IncidentRepository = {
        save: vi.fn(),
        saveIfAbsent: vi.fn(() => Promise.resolve('created' as const)),
        findById: vi.fn(),
        findAll: vi.fn(),
        findPage: vi.fn(() =>
          Promise.reject(new Error('Incident repository findPage failed')),
        ),
      };

      const app = await buildApp({
        logger: false,
        incidentRepository: repository,
      });

      try {
        const response = await app.inject({
          method: 'GET',
          url: '/incidents',
        });

        expect(response.statusCode).not.toBe(200);
        expect(response.statusCode).toBeGreaterThanOrEqual(500);
        expect(response.json<unknown>()).not.toEqual([]);
        expect(response.body).not.toMatch(/DynamoDB|UnrecognizedClient|AWS/i);
      } finally {
        await app.close();
      }
    });
  });
});
