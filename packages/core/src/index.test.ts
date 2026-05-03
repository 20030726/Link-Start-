import { describe, expect, it } from 'vitest';
import { TELEMETRY_DISPLAY_FIELDS, formatTelemetryValue } from './index.js';

describe('formatTelemetryValue', () => {
  it('formats numeric telemetry with precision and unit', () => {
    const latency = TELEMETRY_DISPLAY_FIELDS.find((field) => field.key === 'latencyMs');

    expect(latency).toBeDefined();
    expect(
      formatTelemetryValue(
        {
          deviceId: 'endpoint-1',
          timestamp: '2026-05-03T00:00:00.000Z',
          latencyMs: 18.4,
        },
        latency!,
      ),
    ).toBe('18 ms');
  });

  it('returns N/A for missing telemetry values', () => {
    const signal = TELEMETRY_DISPLAY_FIELDS.find((field) => field.key === 'rssiDbm');

    expect(signal).toBeDefined();
    expect(
      formatTelemetryValue(
        {
          deviceId: 'device-1',
          timestamp: '2026-05-03T00:00:00.000Z',
        },
        signal!,
      ),
    ).toBe('N/A');
  });
});
