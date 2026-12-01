import type { IncidentNotifier } from '../../../../packages/notifications/src/index.js';

import type { ProcessorConfig } from '../config.js';
import { createIncidentNotifier } from './create-incident-notifier.js';
import { FanOutIncidentNotifier } from './fan-out-incident-notifier.js';
import { SlackIncidentNotifier } from './slack-incident-notifier.js';

let cachedNotifier: IncidentNotifier | undefined;

/**
 * Resolve notifier factory config from processor env/config.
 */
export function resolveProcessorNotifierConfig(config: ProcessorConfig):
  | { provider: 'fake' }
  | { provider: 'none' }
  | {
      provider: 'sns';
      topicArn: string;
      region: string;
      publicUiBaseUrl?: string;
    } {
  if (config.incidentNotifier === 'fake') {
    return { provider: 'fake' };
  }
  if (config.incidentNotifier === 'none') {
    return { provider: 'none' };
  }

  const topicArn = config.snsIncidentTopicArn?.trim();
  if (!topicArn) {
    throw new Error(
      'SNS_INCIDENT_TOPIC_ARN is required when INCIDENT_NOTIFIER=sns',
    );
  }

  const resolved: {
    provider: 'sns';
    topicArn: string;
    region: string;
    publicUiBaseUrl?: string;
  } = {
    provider: 'sns',
    topicArn,
    region: process.env.AWS_REGION?.trim() || 'us-east-1',
  };
  if (config.publicUiBaseUrl !== undefined) {
    resolved.publicUiBaseUrl = config.publicUiBaseUrl;
  }
  return resolved;
}

/** Safe log label: sns, fake, none, slack, or sns+slack. */
export function processorNotifierLabel(config: ProcessorConfig): string {
  const slack = config.slackWebhookUrl !== undefined;
  if (slack && config.incidentNotifier === 'none') {
    return 'slack';
  }
  if (slack) {
    return `${config.incidentNotifier}+slack`;
  }
  return config.incidentNotifier;
}

function withOptionalSlack(
  primary: IncidentNotifier,
  config: ProcessorConfig,
): IncidentNotifier {
  const webhookUrl = config.slackWebhookUrl;
  if (webhookUrl === undefined) {
    return primary;
  }

  const slackOptions: ConstructorParameters<typeof SlackIncidentNotifier>[0] = {
    webhookUrl,
  };
  if (config.publicUiBaseUrl !== undefined) {
    slackOptions.publicUiBaseUrl = config.publicUiBaseUrl;
  }
  const slack = new SlackIncidentNotifier(slackOptions);
  if (config.incidentNotifier === 'none') {
    return slack;
  }
  return new FanOutIncidentNotifier([primary, slack]);
}

/** Cold-start cached notifier for Lambda composition. */
export function getProcessorNotifier(
  config: ProcessorConfig,
): IncidentNotifier {
  if (!cachedNotifier) {
    cachedNotifier = withOptionalSlack(
      createIncidentNotifier(resolveProcessorNotifierConfig(config)),
      config,
    );
  }
  return cachedNotifier;
}

/** Test helper. */
export function resetProcessorNotifierCache(): void {
  cachedNotifier = undefined;
}
