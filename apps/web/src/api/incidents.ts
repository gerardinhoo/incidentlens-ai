import type {
  CreateIncidentInput,
  IncidentDto,
  IncidentListDto,
  IncidentStatus,
} from '../types/incident';
import { httpRequest, type HttpRequestOptions } from './http-client';

export const DEFAULT_INCIDENT_LIST_LIMIT = 25;

export type GetIncidentsOptions = {
  signal?: AbortSignal;
  nextToken?: string;
  limit?: number;
};

function withSignal(signal?: AbortSignal): Pick<HttpRequestOptions, 'signal'> {
  return signal === undefined ? {} : { signal };
}

/**
 * GET /incidents — newest-first page (default 25).
 */
export function getIncidents(
  options: GetIncidentsOptions = {},
): Promise<IncidentListDto> {
  const params = new URLSearchParams();
  params.set('limit', String(options.limit ?? DEFAULT_INCIDENT_LIST_LIMIT));
  if (options.nextToken !== undefined && options.nextToken.length > 0) {
    params.set('nextToken', options.nextToken);
  }
  return httpRequest<IncidentListDto>(`/incidents?${params.toString()}`, {
    ...withSignal(options.signal),
  });
}

/**
 * GET /incidents/:id — fetch a single incident by id.
 */
export function getIncidentById(
  id: string,
  signal?: AbortSignal,
): Promise<IncidentDto> {
  const encodedId = encodeURIComponent(id);
  return httpRequest<IncidentDto>(
    `/incidents/${encodedId}`,
    withSignal(signal),
  );
}

/**
 * POST /incidents — create an incident (manual / client create).
 */
export function createIncident(
  input: CreateIncidentInput,
  signal?: AbortSignal,
): Promise<IncidentDto> {
  return httpRequest<IncidentDto>('/incidents', {
    method: 'POST',
    body: input,
    ...withSignal(signal),
  });
}

/**
 * PATCH /incidents/:id/status — update lifecycle status.
 */
export function updateIncidentStatus(
  id: string,
  status: IncidentStatus,
  signal?: AbortSignal,
): Promise<IncidentDto> {
  const encodedId = encodeURIComponent(id);
  return httpRequest<IncidentDto>(`/incidents/${encodedId}/status`, {
    method: 'PATCH',
    body: { status },
    ...withSignal(signal),
  });
}

/**
 * PATCH /incidents/:id/assignee — take ownership as the signed-in operator.
 */
export function updateIncidentAssignee(
  id: string,
  signal?: AbortSignal,
): Promise<IncidentDto> {
  const encodedId = encodeURIComponent(id);
  return httpRequest<IncidentDto>(`/incidents/${encodedId}/assignee`, {
    method: 'PATCH',
    body: {},
    ...withSignal(signal),
  });
}
