import {
  buildEndpointActionDefinitions,
  getEndpointSignalLabel,
  type Device,
  type EndpointActionDefinition,
  type EndpointMetrics,
  type TerminalLogEntry,
} from '@iot-terminal/core';

export interface QuickAction extends EndpointActionDefinition {
  accent: 'cyan' | 'green' | 'yellow' | 'magenta';
}

export function buildQuickActions(endpoint: Device | undefined): QuickAction[] {
  return buildEndpointActionDefinitions(endpoint).map((action) => ({
    ...action,
    accent: getActionAccent(action.id),
  }));
}

export function getWorkspaceBorderColor(
  device: Device | undefined,
  metrics: EndpointMetrics | undefined,
  pulseFrame: number,
): 'cyan' | 'blue' | 'green' | 'yellow' | 'magenta' | 'gray' {
  if (!device) return 'gray';
  if (device.status === 'error') return 'magenta';
  if (device.status === 'warning') return pulseFrame % 2 === 0 ? 'yellow' : 'magenta';
  if (device.status === 'online') return pulseFrame % 2 === 0 ? 'cyan' : 'blue';
  if (metrics?.health === 'nominal') return 'green';
  return 'gray';
}

export function getWorkspaceSignal(
  device: Device | undefined,
  metrics: EndpointMetrics | undefined,
  pulseFrame: number,
) {
  return getEndpointSignalLabel(device, metrics, pulseFrame);
}

export function statusColor(status: string) {
  if (status === 'online') return 'green';
  if (status === 'warning') return 'yellow';
  if (status === 'error') return 'red';
  return 'gray';
}

export function logColor(level: TerminalLogEntry['level']) {
  if (level === 'error') return 'red';
  if (level === 'warn') return 'yellow';
  return 'gray';
}

function getActionAccent(actionId: EndpointActionDefinition['id']) {
  if (actionId === 'snapshot' || actionId === 'led-on') return 'green';
  if (actionId === 'led-toggle' || actionId === 'lcd-clear') return 'yellow';
  if (actionId === 'led-off') return 'magenta';
  return 'cyan';
}
