import { describe, expect, it } from 'vitest';

import { buildIncidentConsoleUrl } from './incident-console-url.js';

describe('buildIncidentConsoleUrl', () => {
  it('joins CloudFront origin and incident id', () => {
    expect(
      buildIncidentConsoleUrl(
        'https://d111111abcdef8.cloudfront.net',
        'inc-123',
      ),
    ).toBe('https://d111111abcdef8.cloudfront.net/incidents/inc-123');
  });

  it('strips a trailing slash on the base URL', () => {
    expect(
      buildIncidentConsoleUrl('https://console.example.com/', 'inc-1'),
    ).toBe('https://console.example.com/incidents/inc-1');
  });

  it('encodes the incident id in the path', () => {
    expect(
      buildIncidentConsoleUrl('https://console.example.com', 'id/with spaces'),
    ).toBe('https://console.example.com/incidents/id%2Fwith%20spaces');
  });

  it('returns undefined when the base URL is missing or unsafe', () => {
    expect(buildIncidentConsoleUrl(undefined, 'inc-1')).toBeUndefined();
    expect(buildIncidentConsoleUrl('   ', 'inc-1')).toBeUndefined();
    expect(
      buildIncidentConsoleUrl('javascript:alert(1)', 'inc-1'),
    ).toBeUndefined();
    expect(
      buildIncidentConsoleUrl('https://console.example.com', ''),
    ).toBeUndefined();
  });
});
