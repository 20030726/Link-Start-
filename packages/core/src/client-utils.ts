import type { CommandName, Device, DiscoveredEndpoint, EndpointCommand, EndpointMetrics } from './index.js';

export interface EndpointActionDefinition {
  id: string;
  label: string;
  description: string;
  command: string;
}

export function buildEndpointActionDefinitions(
  endpoint: Pick<Device, 'capabilities'> | undefined,
  options?: { lcdDemoText?: string },
): EndpointActionDefinition[] {
  if (!endpoint) return [];

  const actions: EndpointActionDefinition[] = [];
  const supports = new Set(endpoint.capabilities);

  if (supports.has('device.ping')) {
    actions.push({
      id: 'ping',
      label: 'Ping',
      description: 'Reachability check',
      command: 'device.ping',
    });
  }

  if (supports.has('telemetry.getSnapshot')) {
    actions.push({
      id: 'snapshot',
      label: 'Snapshot',
      description: 'Refresh live status',
      command: 'telemetry.getSnapshot',
    });
  }

  if (supports.has('led.toggle')) {
    actions.push({
      id: 'led-toggle',
      label: 'LED Toggle',
      description: 'Flip LED state',
      command: 'led.toggle',
    });
  }

  if (supports.has('led.set')) {
    actions.push(
      {
        id: 'led-on',
        label: 'LED On',
        description: 'Drive LED high',
        command: 'led.set on',
      },
      {
        id: 'led-off',
        label: 'LED Off',
        description: 'Drive LED low',
        command: 'led.set off',
      },
    );
  }

  if (supports.has('esp32.lcd.print')) {
    actions.push({
      id: 'lcd-print',
      label: 'LCD Demo',
      description: 'Print default text',
      command: `esp32.lcd.print ${options?.lcdDemoText ?? 'Hello from Terminal'}`,
    });
  }

  if (supports.has('esp32.lcd.clear')) {
    actions.push({
      id: 'lcd-clear',
      label: 'LCD Clear',
      description: 'Clear the panel',
      command: 'esp32.lcd.clear',
    });
  }

  return actions;
}

export function sanitizeCommandInput(input: string) {
  return input.replace(/[\r\n]+/g, '').replace(/\t/g, ' ');
}

export function createEndpointCommandFromInput(
  endpointId: string,
  command: string,
  now = new Date(),
): EndpointCommand<Record<string, unknown>> {
  return {
    id: `cmd-${now.getTime()}`,
    endpointId,
    name: resolveCommandName(command),
    payload: resolveCommandPayload(command),
    createdAt: now.toISOString(),
  };
}

export function resolveCommandName(command: string): CommandName {
  const normalized = command.trim().toLowerCase();

  if (normalized.includes('lcd.clear')) return 'esp32.lcd.clear';
  if (normalized.includes('lcd.print')) return 'esp32.lcd.print';
  if (normalized.includes('led.toggle')) return 'led.toggle';
  if (normalized.includes('led.set')) return 'led.set';
  if (normalized.includes('pin.read')) return 'esp32.pin.read';
  if (normalized.includes('pin.write')) return 'esp32.pin.write';
  if (normalized.includes('serial.send')) return 'esp32.serial.send';
  if (normalized.includes('snapshot')) return 'telemetry.getSnapshot';

  return 'device.ping';
}

export function resolveCommandPayload(command: string): Record<string, unknown> {
  const normalized = command.trim().toLowerCase();

  if (normalized.includes('lcd.print')) {
    return { text: command.replace(/^.*lcd\.print\s*/i, '').trim() || 'Hello from Terminal' };
  }

  if (normalized.includes('led.set')) {
    return { on: normalized.includes('on') };
  }

  return {};
}

export function applyAliases<T extends { id: string; name: string }>(
  items: readonly T[],
  aliases: Record<string, string>,
): T[] {
  return items.map((item) => ({
    ...item,
    name: aliases[item.id] ?? item.name,
  }));
}

export function getEndpointSignalLabel(
  device: Pick<Device, 'status'> | undefined,
  metrics: Pick<EndpointMetrics, 'uptimeSec' | 'health'> | undefined,
  pulseFrame: number,
) {
  if (!device) return 'NO LINK';
  if (device.status === 'online') {
    const spinner = ['<>', '<<', '>>', '><'][pulseFrame % 4];
    return `${spinner} ACTIVE ${metrics?.uptimeSec ? `${Math.floor(metrics.uptimeSec)}s` : ''}`.trim();
  }
  if (device.status === 'warning') return 'DEGRADED';
  if (device.status === 'error') return 'FAULT';
  if (metrics?.health === 'nominal') return 'READY';
  return 'IDLE';
}
