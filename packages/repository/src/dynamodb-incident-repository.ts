import { ConditionalCheckFailedException } from '@aws-sdk/client-dynamodb';
import {
  GetCommand,
  PutCommand,
  QueryCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import {
  INCIDENT_STATUSES,
  type Incident,
  type IncidentStatus,
} from '../../domain/src/index.js';

import {
  DEFAULT_INCIDENT_LIST_LIMIT,
  decodeIncidentListToken,
  encodeIncidentListToken,
  InvalidIncidentListTokenError,
  type FindPageOptions,
  type IncidentListPage,
} from './incident-list-page.js';
import type {
  IncidentRepository,
  SaveIfAbsentResult,
} from './incident-repository.js';
import { sortIncidentsNewestFirst } from './sort-incidents.js';

type GsiCursor = {
  status: IncidentStatus;
  createdAt: string;
  id: string;
};

type DdbListToken = {
  v: 1;
  k: Partial<Record<IncidentStatus, GsiCursor>>;
};

/** GSI for GET /incidents: partition status, sort createdAt (US-050). */
export const INCIDENTS_STATUS_CREATED_AT_INDEX = 'status-createdAt-index';

function toPersistenceError(operation: string, error: unknown): Error {
  return new Error(`Incident repository ${operation} failed`, {
    cause: error,
  });
}

function asIncident(item: Record<string, unknown>): Incident {
  return item as unknown as Incident;
}

/**
 * True when DynamoDB rejected a conditional write because the item exists.
 * Checks the public ConditionalCheckFailedException type and error.name —
 * not private SDK internals.
 */
export function isConditionalCheckFailedException(error: unknown): boolean {
  if (error instanceof ConditionalCheckFailedException) {
    return true;
  }
  if (typeof error !== 'object' || error === null || !('name' in error)) {
    return false;
  }
  return error.name === 'ConditionalCheckFailedException';
}

/**
 * DynamoDB-backed IncidentRepository.
 * Stores Incident fields as-is with `id` as the partition key.
 */
export class DynamoDbIncidentRepository implements IncidentRepository {
  constructor(
    private readonly documentClient: DynamoDBDocumentClient,
    private readonly tableName: string,
  ) {}

  async save(incident: Incident): Promise<Incident> {
    try {
      await this.documentClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: incident,
        }),
      );
      return incident;
    } catch (error) {
      throw toPersistenceError('save', error);
    }
  }

  async saveIfAbsent(incident: Incident): Promise<SaveIfAbsentResult> {
    try {
      await this.documentClient.send(
        new PutCommand({
          TableName: this.tableName,
          Item: incident,
          ConditionExpression: 'attribute_not_exists(#id)',
          ExpressionAttributeNames: {
            '#id': 'id',
          },
        }),
      );
      return 'created';
    } catch (error) {
      if (isConditionalCheckFailedException(error)) {
        return 'duplicate';
      }
      throw toPersistenceError('saveIfAbsent', error);
    }
  }

  async findById(id: string): Promise<Incident | undefined> {
    try {
      const result = await this.documentClient.send(
        new GetCommand({
          TableName: this.tableName,
          Key: { id },
        }),
      );

      if (result.Item === undefined) {
        return undefined;
      }

      return asIncident(result.Item);
    } catch (error) {
      throw toPersistenceError('findById', error);
    }
  }

  async findAll(): Promise<Incident[]> {
    try {
      const pages = await Promise.all(
        INCIDENT_STATUSES.map((status) => this.queryByStatus(status)),
      );
      return sortIncidentsNewestFirst(pages.flat());
    } catch (error) {
      throw toPersistenceError('findAll', error);
    }
  }

  async findPage(options: FindPageOptions = {}): Promise<IncidentListPage> {
    const limit = options.limit ?? DEFAULT_INCIDENT_LIST_LIMIT;
    try {
      const cursors = decodeDdbListToken(options.nextToken);
      const buffers: Record<IncidentStatus, Incident[]> = {
        open: [],
        investigating: [],
        resolved: [],
      };
      const items: Incident[] = [];
      const nextCursors: DdbListToken['k'] = { ...cursors };

      const refill = async (status: IncidentStatus): Promise<void> => {
        if (buffers[status].length > 0) {
          return;
        }
        const page = await this.queryStatusChunk(
          status,
          limit,
          nextCursors[status],
        );
        buffers[status] = page;
      };

      while (items.length < limit) {
        await Promise.all(INCIDENT_STATUSES.map((status) => refill(status)));
        const heads = INCIDENT_STATUSES.flatMap((status) => {
          const head = buffers[status][0];
          return head === undefined ? [] : [head];
        });
        if (heads.length === 0) {
          break;
        }
        const winner = sortIncidentsNewestFirst(heads)[0];
        if (winner === undefined) {
          break;
        }
        buffers[winner.status].shift();
        items.push(winner);
        nextCursors[winner.status] = gsiCursor(winner);
      }

      if (items.length === limit) {
        await Promise.all(INCIDENT_STATUSES.map((status) => refill(status)));
      }

      const hasMore = INCIDENT_STATUSES.some(
        (status) => buffers[status].length > 0,
      );
      if (!hasMore) {
        return { items };
      }

      return {
        items,
        nextToken: encodeIncidentListToken({
          v: 1,
          k: nextCursors,
        } satisfies DdbListToken),
      };
    } catch (error) {
      if (error instanceof InvalidIncidentListTokenError) {
        throw error;
      }
      throw toPersistenceError('findPage', error);
    }
  }

  private async queryStatusChunk(
    status: IncidentStatus,
    limit: number,
    cursor: GsiCursor | undefined,
  ): Promise<Incident[]> {
    const result = await this.documentClient.send(
      new QueryCommand({
        TableName: this.tableName,
        IndexName: INCIDENTS_STATUS_CREATED_AT_INDEX,
        KeyConditionExpression: '#status = :status',
        ExpressionAttributeNames: {
          '#status': 'status',
        },
        ExpressionAttributeValues: {
          ':status': status,
        },
        ScanIndexForward: false,
        Limit: limit,
        ...(cursor === undefined ? {} : { ExclusiveStartKey: cursor }),
      }),
    );

    return (result.Items ?? []).map((item) => asIncident(item));
  }

  private async queryByStatus(status: IncidentStatus): Promise<Incident[]> {
    const incidents: Incident[] = [];
    let exclusiveStartKey: Record<string, unknown> | undefined;

    do {
      const result = await this.documentClient.send(
        new QueryCommand({
          TableName: this.tableName,
          IndexName: INCIDENTS_STATUS_CREATED_AT_INDEX,
          KeyConditionExpression: '#status = :status',
          ExpressionAttributeNames: {
            '#status': 'status',
          },
          ExpressionAttributeValues: {
            ':status': status,
          },
          ScanIndexForward: false,
          ...(exclusiveStartKey === undefined
            ? {}
            : { ExclusiveStartKey: exclusiveStartKey }),
        }),
      );

      incidents.push(...(result.Items ?? []).map((item) => asIncident(item)));
      exclusiveStartKey = result.LastEvaluatedKey;
    } while (exclusiveStartKey !== undefined);

    return incidents;
  }
}

function gsiCursor(incident: Incident): GsiCursor {
  return {
    status: incident.status,
    createdAt: incident.createdAt,
    id: incident.id,
  };
}

function decodeDdbListToken(nextToken: string | undefined): DdbListToken['k'] {
  if (nextToken === undefined) {
    return {};
  }

  const payload = decodeIncidentListToken(nextToken);
  if (
    typeof payload !== 'object' ||
    payload === null ||
    !('v' in payload) ||
    payload.v !== 1 ||
    !('k' in payload) ||
    typeof payload.k !== 'object' ||
    payload.k === null
  ) {
    throw new InvalidIncidentListTokenError();
  }

  const cursors: DdbListToken['k'] = {};
  for (const status of INCIDENT_STATUSES) {
    if (!Object.prototype.hasOwnProperty.call(payload.k, status)) {
      continue;
    }
    const value: unknown = Reflect.get(payload.k, status);
    if (
      typeof value !== 'object' ||
      value === null ||
      !('status' in value) ||
      !('createdAt' in value) ||
      !('id' in value) ||
      value.status !== status ||
      typeof value.createdAt !== 'string' ||
      typeof value.id !== 'string' ||
      value.createdAt.length === 0 ||
      value.id.length === 0
    ) {
      throw new InvalidIncidentListTokenError();
    }
    cursors[status] = {
      status,
      createdAt: value.createdAt,
      id: value.id,
    };
  }

  return cursors;
}
