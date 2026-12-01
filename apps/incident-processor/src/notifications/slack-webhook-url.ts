/**
 * Incoming Webhooks are HTTPS posts to hooks.slack.com/services/...
 * Reject anything else so a bad env cannot turn notify() into open SSRF.
 */
export function isSlackIncomingWebhookUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  return (
    parsed.protocol === 'https:' &&
    parsed.hostname === 'hooks.slack.com' &&
    parsed.pathname.startsWith('/services/') &&
    parsed.pathname.length > '/services/'.length
  );
}
