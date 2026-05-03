import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { applyAliases, type Device, type DiscoveredEndpoint } from '@iot-terminal/core';

const ENDPOINT_ALIAS_PATH = resolve(process.cwd(), 'config/endpoint-aliases.json');

export function readEndpointAliases() {
  if (!existsSync(ENDPOINT_ALIAS_PATH)) return {} as Record<string, string>;

  try {
    return JSON.parse(readFileSync(ENDPOINT_ALIAS_PATH, 'utf8')) as Record<string, string>;
  } catch {
    return {} as Record<string, string>;
  }
}

export function writeEndpointAliases(aliases: Record<string, string>) {
  mkdirSync(dirname(ENDPOINT_ALIAS_PATH), { recursive: true });
  writeFileSync(ENDPOINT_ALIAS_PATH, `${JSON.stringify(aliases, null, 2)}\n`, 'utf8');
}

export function applyDeviceAliases(devices: Device[], aliases: Record<string, string>) {
  return applyAliases(devices, aliases);
}

export function applyDiscoveredEndpointAliases(
  endpoints: DiscoveredEndpoint[],
  aliases: Record<string, string>,
) {
  return applyAliases(endpoints, aliases);
}
