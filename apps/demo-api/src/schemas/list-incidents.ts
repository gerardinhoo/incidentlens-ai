import type { FastifySchema } from 'fastify';

export const listIncidentsQuerySchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    limit: {
      type: 'string',
      pattern: '^[0-9]+$',
    },
    nextToken: {
      type: 'string',
      minLength: 1,
      maxLength: 8192,
    },
  },
} as const;

export const listIncidentsSchema = {
  querystring: listIncidentsQuerySchema,
} satisfies FastifySchema;
