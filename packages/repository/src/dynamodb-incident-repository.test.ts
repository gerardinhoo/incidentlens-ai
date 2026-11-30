import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { createIncident } from '../../domain/src/index.js';

import {
  DynamoDbIncidentRepository,
  INCIDENTS_STATUS_CREATED_AT_INDEX,
  isConditionalCheckFailedException,
} from './dynamodb-incident-repository.js';

function asQueryCommand(command: unknown): QueryCommand {
  expect(command).toBeInstanceOf(QueryCommand);
  return command as QueryCommand;
}

function queriedStatus(command: unknown): string | undefined {
  const value: unknown =
    asQueryCommand(command).input.ExpressionAttributeValues?.[':status'];
  return typeof value === 'string' ? value : undefined;
}

describe('DynamoDbIncidentRepository', () => {
  const send = vi.fn();
  const documentClient = { send } as unknown as DynamoDBDocumentClient;
  const tableName = 'incidents';
  let repository: DynamoDbIncidentRepository;

  beforeEach(() => {
    send.mockReset();
    repository = new DynamoDbIncidentRepository(documentClient, tableName);
  });

  it('save sends PutCommand with the table name and incident item', async () => {
    const incident = createIncident({
      title: 'API down',
      source: 'demo-api',
      severity: 'high',
      errorType: 'TimeoutError',
    });
    send.mockResolvedValue({});

    const saved = await repository.save(incident);

    expect(saved).toEqual(incident);
    expect(send).toHaveBeenCalledTimes(1);

    const command = send.mock.calls[0]?.[0] as PutCommand;
    expect(command).toBeInstanceOf(PutCommand);
    expect(command.input).toEqual({
      TableName: tableName,
      Item: incident,
    });
  });

  it('save writes analysis fields on the PutItem item', async () => {
    const pending = {
      ...createIncident({
        title: 'API down',
        source: 'demo-api',
        severity: 'high',
        errorType: 'TimeoutError',
      }),
      analysis: {
        status: 'completed' as const,
        summary: 'Timeout observed.',
        possibleCause: 'A possible cause is upstream latency.',
        recommendedActions: ['Inspect logs.'],
        analyzedAt: '2026-01-01T00:00:00.000Z',
      },
    };
    send.mockResolvedValue({});

    await repository.save(pending);

    const command = send.mock.calls[0]?.[0] as PutCommand;
    expect(command.input.Item).toEqual(pending);
    expect(command.input.ConditionExpression).toBeUndefined();
  });

  it('findById sends GetCommand with id and returns an Incident when found', async () => {
    const incident = createIncident({
      title: 'API down',
      source: 'demo-api',
      severity: 'high',
      errorType: 'TimeoutError',
    });
    send.mockResolvedValue({ Item: incident });

    const found = await repository.findById(incident.id);

    expect(found).toEqual(incident);

    const command = send.mock.calls[0]?.[0] as GetCommand;
    expect(command).toBeInstanceOf(GetCommand);
    expect(command.input).toEqual({
      TableName: tableName,
      Key: { id: incident.id },
    });
  });

  it('findById returns undefined when the item is missing', async () => {
    send.mockResolvedValue({});

    await expect(repository.findById('missing-id')).resolves.toBeUndefined();
  });

  it('findAll Queries the status-createdAt GSI per status and returns newest first', async () => {
    const olderOpen = {
      ...createIncident({
        title: 'Older open',
        source: 'demo-api',
        severity: 'low',
        errorType: 'Error',
      }),
      status: 'open' as const,
      createdAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:00.000Z',
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    };
    const newerInvestigating = {
      ...createIncident({
        title: 'Newer investigating',
        source: 'demo-api',
        severity: 'medium',
        errorType: 'Error',
      }),
      status: 'investigating' as const,
      createdAt: '2026-01-02T10:00:00.000Z',
      updatedAt: '2026-01-02T10:00:00.000Z',
      id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    };
    send.mockImplementation((command: unknown) => {
      const status = queriedStatus(command);
      if (status === 'open') {
        return Promise.resolve({ Items: [olderOpen] });
      }
      if (status === 'investigating') {
        return Promise.resolve({ Items: [newerInvestigating] });
      }
      return Promise.resolve({});
    });

    const found = await repository.findAll();

    expect(found).toEqual([newerInvestigating, olderOpen]);
    expect(send).toHaveBeenCalledTimes(3);
    for (const [command] of send.mock.calls) {
      const query = asQueryCommand(command);
      expect(query.input).toMatchObject({
        TableName: tableName,
        IndexName: INCIDENTS_STATUS_CREATED_AT_INDEX,
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: { '#status': 'status' },
        ScanIndexForward: false,
      });
    }
    const queriedStatuses = send.mock.calls.map(([command]) =>
      queriedStatus(command),
    );
    expect(queriedStatuses).toEqual(
      expect.arrayContaining(['open', 'investigating', 'resolved']),
    );
    expect(queriedStatuses).toHaveLength(3);
  });

  it('findAll follows LastEvaluatedKey for a status partition', async () => {
    const first = {
      ...createIncident({
        title: 'First page',
        source: 'demo-api',
        severity: 'high',
        errorType: 'Error',
      }),
      status: 'open' as const,
    };
    const second = {
      ...createIncident({
        title: 'Second page',
        source: 'demo-api',
        severity: 'high',
        errorType: 'Error',
      }),
      status: 'open' as const,
    };
    const cursor = { status: 'open', createdAt: first.createdAt, id: first.id };
    send.mockImplementation((command: unknown) => {
      const query = asQueryCommand(command);
      if (queriedStatus(query) !== 'open') {
        return Promise.resolve({});
      }
      if (query.input.ExclusiveStartKey === undefined) {
        return Promise.resolve({
          Items: [first],
          LastEvaluatedKey: cursor,
        });
      }
      expect(query.input.ExclusiveStartKey).toEqual(cursor);
      return Promise.resolve({ Items: [second] });
    });

    await expect(repository.findAll()).resolves.toEqual(
      expect.arrayContaining([first, second]),
    );
    const openQueries = send.mock.calls.filter(
      ([command]) => queriedStatus(command) === 'open',
    );
    expect(openQueries).toHaveLength(2);
  });

  it('findAll returns an empty array when every status Query has no Items', async () => {
    send.mockResolvedValue({});

    await expect(repository.findAll()).resolves.toEqual([]);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it('findPage Queries with Limit and returns an opaque nextToken', async () => {
    const first = {
      ...createIncident({
        title: 'Newest',
        source: 'demo-api',
        severity: 'high',
        errorType: 'Error',
      }),
      status: 'open' as const,
      createdAt: '2026-02-02T00:00:00.000Z',
      updatedAt: '2026-02-02T00:00:00.000Z',
    };
    const second = {
      ...createIncident({
        title: 'Older',
        source: 'demo-api',
        severity: 'low',
        errorType: 'Error',
      }),
      status: 'open' as const,
      createdAt: '2026-02-01T00:00:00.000Z',
      updatedAt: '2026-02-01T00:00:00.000Z',
    };
    send.mockImplementation((command: unknown) => {
      const query = asQueryCommand(command);
      expect(query.input.Limit).toBe(1);
      if (queriedStatus(query) !== 'open') {
        return Promise.resolve({});
      }
      if (query.input.ExclusiveStartKey === undefined) {
        return Promise.resolve({ Items: [first] });
      }
      const startKey: unknown = query.input.ExclusiveStartKey;
      if (
        typeof startKey === 'object' &&
        startKey !== null &&
        'id' in startKey &&
        startKey.id === first.id
      ) {
        return Promise.resolve({ Items: [second] });
      }
      return Promise.resolve({});
    });

    const page = await repository.findPage({ limit: 1 });

    expect(page.items).toEqual([first]);
    expect(page.nextToken).toEqual(expect.any(String));

    send.mockClear();
    send.mockImplementation((command: unknown) => {
      const query = asQueryCommand(command);
      if (queriedStatus(query) !== 'open') {
        return Promise.resolve({});
      }
      const startKey: unknown = query.input.ExclusiveStartKey;
      if (
        typeof startKey === 'object' &&
        startKey !== null &&
        'id' in startKey &&
        startKey.id === first.id
      ) {
        return Promise.resolve({ Items: [second] });
      }
      return Promise.resolve({});
    });

    expect(page.nextToken).toEqual(expect.any(String));
    const next = await repository.findPage({
      limit: 1,
      nextToken: page.nextToken!,
    });
    expect(next.items).toEqual([second]);
  });

  it('findPage rejects a malformed nextToken without calling DynamoDB', async () => {
    await expect(repository.findPage({ nextToken: '%%%' })).rejects.toThrow(
      'Invalid list page token',
    );
    expect(send).not.toHaveBeenCalled();
  });

  it('wraps DynamoDB failures without exposing AWS error details', async () => {
    send.mockRejectedValue(new Error('UnrecognizedClientException: bad key'));

    await expect(
      repository.save(
        createIncident({
          title: 'API down',
          source: 'demo-api',
          severity: 'high',
          errorType: 'TimeoutError',
        }),
      ),
    ).rejects.toThrow('Incident repository save failed');
  });

  it('propagates wrapped errors from findById and findAll', async () => {
    send.mockRejectedValue(new Error('ProvisionedThroughputExceededException'));

    await expect(repository.findById('any-id')).rejects.toThrow(
      'Incident repository findById failed',
    );

    await expect(repository.findAll()).rejects.toThrow(
      'Incident repository findAll failed',
    );
  });

  describe('saveIfAbsent', () => {
    it('sends a conditional PutCommand and returns created', async () => {
      const incident = createIncident(
        {
          title: 'Auto',
          source: 'demo-api',
          severity: 'high',
          errorType: 'Error',
        },
        { id: 'auto_abc123' },
      );
      send.mockResolvedValue({});

      await expect(repository.saveIfAbsent(incident)).resolves.toBe('created');
      expect(send).toHaveBeenCalledTimes(1);

      const command = send.mock.calls[0]?.[0] as PutCommand;
      expect(command).toBeInstanceOf(PutCommand);
      expect(command.input).toEqual({
        TableName: tableName,
        Item: incident,
        ConditionExpression: 'attribute_not_exists(#id)',
        ExpressionAttributeNames: { '#id': 'id' },
      });
      expect(command.input.Item?.id).toBe('auto_abc123');
    });

    it('returns duplicate on ConditionalCheckFailedException without a second write', async () => {
      const incident = createIncident(
        {
          title: 'Auto',
          source: 'demo-api',
          severity: 'high',
          errorType: 'Error',
        },
        { id: 'auto_dup' },
      );
      send.mockRejectedValue(
        new ConditionalCheckFailedException({
          message: 'The conditional request failed',
          $metadata: {},
        }),
      );

      await expect(repository.saveIfAbsent(incident)).resolves.toBe(
        'duplicate',
      );
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[0]).toBeInstanceOf(PutCommand);
      expect(send.mock.calls.some((c) => c[0] instanceof GetCommand)).toBe(
        false,
      );
    });

    it('returns duplicate when error.name is ConditionalCheckFailedException', async () => {
      send.mockRejectedValue({
        name: 'ConditionalCheckFailedException',
        message: 'The conditional request failed',
      });

      await expect(
        repository.saveIfAbsent(
          createIncident(
            {
              title: 'Auto',
              source: 'demo-api',
              severity: 'high',
              errorType: 'Error',
            },
            { id: 'auto_name' },
          ),
        ),
      ).resolves.toBe('duplicate');
    });

    it('propagates non-conditional SDK errors', async () => {
      send.mockRejectedValue(new Error('AccessDeniedException'));

      await expect(
        repository.saveIfAbsent(
          createIncident({
            title: 'Auto',
            source: 'demo-api',
            severity: 'high',
            errorType: 'Error',
          }),
        ),
      ).rejects.toThrow('Incident repository saveIfAbsent failed');
    });

    it('does not issue GetCommand for duplicate checking', async () => {
      send.mockResolvedValue({});
      await repository.saveIfAbsent(
        createIncident({
          title: 'Auto',
          source: 'demo-api',
          severity: 'high',
          errorType: 'Error',
        }),
      );
      for (const call of send.mock.calls) {
        expect(call[0]).not.toBeInstanceOf(GetCommand);
      }
    });
  });

  it('detects ConditionalCheckFailedException via helper', () => {
    expect(
      isConditionalCheckFailedException(
        new ConditionalCheckFailedException({
          message: 'fail',
          $metadata: {},
        }),
      ),
    ).toBe(true);
    expect(
      isConditionalCheckFailedException({
        name: 'ConditionalCheckFailedException',
      }),
    ).toBe(true);
    expect(isConditionalCheckFailedException(new Error('AccessDenied'))).toBe(
      false,
    );
  });
});
