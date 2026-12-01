import { describe, expect, it, vi } from 'vitest';

import { IncidentNotificationError } from '../../../../packages/notifications/src/index.js';

import { SlackIncidentNotifier } from './slack-incident-notifier.js';

const webhookUrl = 'https://hooks.slack.com/services/T000/B000/XXX';

const input = {
  incidentId: 'inc-1',
  title: 'Database timeout',
  source: 'payments-api',
  severity: 'high' as const,
  status: 'open' as const,
  createdAt: '2026-08-09T12:00:00.000Z',
};

describe('SlackIncidentNotifier', () => {
  it('POSTs allow-listed text to the webhook', async () => {
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    const notifier = new SlackIncidentNotifier({
      webhookUrl,
      fetchImpl,
      publicUiBaseUrl: 'https://d111111abcdef8.cloudfront.net',
    });

    await notifier.notify(input);

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] as [
      string,
      { method?: string; headers?: Record<string, string>; body?: string },
    ];
    expect(url).toBe(webhookUrl);
    expect(init.method).toBe('POST');
    expect(init.headers?.['content-type']).toBe('application/json');
    const payload = JSON.parse(init.body ?? '{}') as { text?: string };
    expect(payload.text).toContain('[IncidentLens][HIGH]');
    expect(payload.text).toContain('inc-1');
    expect(payload.text).toContain(
      'https://d111111abcdef8.cloudfront.net/incidents/inc-1',
    );
    expect(payload.text).not.toMatch(/T000|B000|XXX/);
  });

  it('maps non-2xx and network errors to IncidentNotificationError', async () => {
    const failing = new SlackIncidentNotifier({
      webhookUrl,
      fetchImpl: vi.fn().mockResolvedValue({ ok: false, status: 500 }),
    });
    await expect(failing.notify(input)).rejects.toMatchObject({
      category: 'SLACK_WEBHOOK_FAILED',
    } satisfies Partial<IncidentNotificationError>);

    const offline = new SlackIncidentNotifier({
      webhookUrl,
      fetchImpl: vi.fn().mockRejectedValue(new Error('ECONNRESET')),
    });
    await expect(offline.notify(input)).rejects.toBeInstanceOf(
      IncidentNotificationError,
    );
  });

  it('rejects a non-Slack webhook URL without calling fetch', () => {
    const fetchImpl = vi.fn();
    expect(
      () =>
        new SlackIncidentNotifier({
          webhookUrl: 'https://example.com/hooks',
          fetchImpl,
        }),
    ).toThrow(/SLACK_WEBHOOK_URL/);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
