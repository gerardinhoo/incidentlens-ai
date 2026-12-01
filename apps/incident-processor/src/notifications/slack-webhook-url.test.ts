import { describe, expect, it } from 'vitest';

import { isSlackIncomingWebhookUrl } from './slack-webhook-url.js';

describe('isSlackIncomingWebhookUrl', () => {
  it('accepts a Slack Incoming Webhook URL', () => {
    expect(
      isSlackIncomingWebhookUrl(
        'https://hooks.slack.com/services/T000/B000/XXX',
      ),
    ).toBe(true);
  });

  it('rejects non-Slack or non-https URLs', () => {
    expect(isSlackIncomingWebhookUrl('')).toBe(false);
    expect(
      isSlackIncomingWebhookUrl(
        'http://hooks.slack.com/services/T000/B000/XXX',
      ),
    ).toBe(false);
    expect(
      isSlackIncomingWebhookUrl('https://evil.example/services/T000/B000/XXX'),
    ).toBe(false);
    expect(isSlackIncomingWebhookUrl('https://hooks.slack.com/')).toBe(false);
    expect(isSlackIncomingWebhookUrl('https://hooks.slack.com/services/')).toBe(
      false,
    );
  });
});
