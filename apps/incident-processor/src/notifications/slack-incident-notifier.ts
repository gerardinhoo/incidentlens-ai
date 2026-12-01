import {
  IncidentNotificationError,
  buildIncidentNotificationMessage,
  type IncidentNotificationInput,
  type IncidentNotifier,
} from '../../../../packages/notifications/src/index.js';

import { isSlackIncomingWebhookUrl } from './slack-webhook-url.js';

export type SlackFetch = (
  url: string,
  init: RequestInit,
) => Promise<Pick<Response, 'ok' | 'status'>>;

export interface SlackIncidentNotifierOptions {
  webhookUrl: string;
  publicUiBaseUrl?: string;
  fetchImpl?: SlackFetch;
}

/**
 * Posts allow-listed incident text to a Slack Incoming Webhook (US-061).
 * Does not log the webhook URL or Slack response body.
 */
export class SlackIncidentNotifier implements IncidentNotifier {
  private readonly webhookUrl: string;
  private readonly publicUiBaseUrl: string | undefined;
  private readonly fetchImpl: SlackFetch;

  constructor(options: SlackIncidentNotifierOptions) {
    const webhookUrl = options.webhookUrl.trim();
    if (!isSlackIncomingWebhookUrl(webhookUrl)) {
      throw new Error(
        'SLACK_WEBHOOK_URL must be an https://hooks.slack.com/services/ Incoming Webhook URL',
      );
    }
    this.webhookUrl = webhookUrl;
    this.publicUiBaseUrl = options.publicUiBaseUrl?.trim() || undefined;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async notify(input: IncidentNotificationInput): Promise<void> {
    const { subject, body } = buildIncidentNotificationMessage(
      input,
      this.publicUiBaseUrl === undefined
        ? {}
        : { publicUiBaseUrl: this.publicUiBaseUrl },
    );

    let response: Pick<Response, 'ok' | 'status'>;
    try {
      response = await this.fetchImpl(this.webhookUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: `${subject}\n\n${body}` }),
      });
    } catch (error) {
      throw new IncidentNotificationError(
        'SLACK_WEBHOOK_FAILED',
        'Incident Slack notification failed',
        { cause: error },
      );
    }

    if (!response.ok) {
      throw new IncidentNotificationError(
        'SLACK_WEBHOOK_FAILED',
        'Incident Slack notification failed',
      );
    }
  }
}
