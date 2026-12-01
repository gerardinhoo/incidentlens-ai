import { describe, expect, it, vi } from 'vitest';

import {
  IncidentNotificationError,
  type IncidentNotifier,
} from '../../../../packages/notifications/src/index.js';

import { FanOutIncidentNotifier } from './fan-out-incident-notifier.js';

const input = {
  incidentId: 'inc-1',
  title: 'Database timeout',
  source: 'payments-api',
  severity: 'high' as const,
  status: 'open' as const,
  createdAt: '2026-08-09T12:00:00.000Z',
};

describe('FanOutIncidentNotifier', () => {
  it('notifies every delegate', async () => {
    const firstNotify = vi.fn().mockResolvedValue(undefined);
    const secondNotify = vi.fn().mockResolvedValue(undefined);
    const first: IncidentNotifier = { notify: firstNotify };
    const second: IncidentNotifier = { notify: secondNotify };
    await new FanOutIncidentNotifier([first, second]).notify(input);
    expect(firstNotify.mock.calls).toEqual([[input]]);
    expect(secondNotify.mock.calls).toEqual([[input]]);
  });

  it('succeeds when at least one channel delivers', async () => {
    const ok: IncidentNotifier = {
      notify: vi.fn().mockResolvedValue(undefined),
    };
    const fail: IncidentNotifier = {
      notify: vi.fn().mockRejectedValue(new Error('boom')),
    };
    await expect(
      new FanOutIncidentNotifier([fail, ok]).notify(input),
    ).resolves.toBeUndefined();
  });

  it('fails when every channel fails', async () => {
    const fail: IncidentNotifier = {
      notify: vi.fn().mockRejectedValue(new Error('boom')),
    };
    await expect(
      new FanOutIncidentNotifier([fail, fail]).notify(input),
    ).rejects.toBeInstanceOf(IncidentNotificationError);
  });
});
