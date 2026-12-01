import {
  IncidentNotificationError,
  type IncidentNotificationInput,
  type IncidentNotifier,
} from '../../../../packages/notifications/src/index.js';

/**
 * Delivers to every delegate. Fails only when every channel fails so email
 * or Slack can still land if the other transport errors.
 */
export class FanOutIncidentNotifier implements IncidentNotifier {
  constructor(private readonly notifiers: readonly IncidentNotifier[]) {
    if (notifiers.length === 0) {
      throw new Error('FanOutIncidentNotifier requires at least one notifier');
    }
  }

  async notify(input: IncidentNotificationInput): Promise<void> {
    const results = await Promise.allSettled(
      this.notifiers.map((notifier) => notifier.notify(input)),
    );
    if (results.some((result) => result.status === 'fulfilled')) {
      return;
    }

    throw new IncidentNotificationError(
      'NOTIFICATION_FAILED',
      'Incident notification publish failed',
    );
  }
}
