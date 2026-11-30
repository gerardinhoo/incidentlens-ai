/**
 * Console URL for an incident on the public SPA (CloudFront).
 * Returns undefined when the base URL is missing or not http(s).
 */
export function buildIncidentConsoleUrl(
  publicUiBaseUrl: string | undefined,
  incidentId: string,
): string | undefined {
  const base = publicUiBaseUrl?.trim();
  const id = incidentId.trim();
  if (base === undefined || base.length === 0 || id.length === 0) {
    return undefined;
  }

  let origin: URL;
  try {
    origin = new URL(base);
  } catch {
    return undefined;
  }

  if (origin.protocol !== 'https:' && origin.protocol !== 'http:') {
    return undefined;
  }

  const trimmed = base.replace(/\/+$/, '');
  return `${trimmed}/incidents/${encodeURIComponent(id)}`;
}
