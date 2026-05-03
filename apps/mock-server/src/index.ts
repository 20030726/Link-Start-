import { SerialPort } from 'serialport';
import { existsSync, readFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  createProtocolMessage,
  type Device,
  type DiscoveredEndpoint,
  type EndpointCommand,
  type EndpointCommandResult,
  type EndpointMetrics,
  type ProtocolMessage,
} from '@iot-terminal/core';

const PORT = Number(process.env.MOCK_SERVER_PORT ?? 8787);
const SERIAL_PORT_PATH = process.env.SERIAL_PORT;
const SERIAL_BAUD_RATE = Number(process.env.SERIAL_BAUD_RATE ?? 115200);
const SERIAL_ENDPOINT_ID = process.env.SERIAL_ENDPOINT_ID ?? 'esp32-xx5r69-serial';
const SERIAL_ENDPOINT_NAME = process.env.SERIAL_ENDPOINT_NAME ?? 'ESP32-XX5R69-Serial';
const SERIAL_BOARD_PROFILE_ID = 'esp32-xx5r69';
const ENDPOINT_ALIAS_PATH = resolve(process.cwd(), 'config/endpoint-aliases.json');
const endpointAliases = readEndpointAliases();
const now = new Date().toISOString();

const endpoints: Device[] = [];

const discoveredEndpoints: DiscoveredEndpoint[] = [];

const metricsByEndpointId: Record<string, EndpointMetrics> = {};
const discoveredNetworkTargets = new Map<string, { address: string; websocketPort: number }>();
const networkSessions = new Map<
  string,
  {
    socket: WebSocket;
    address: string;
    openedAt: number;
    pending?: {
      command: EndpointCommand;
      resolve: (result: EndpointCommandResult) => void;
      timer: NodeJS.Timeout;
    };
  }
>();

const server = new WebSocketServer({ port: PORT });
const serialBridge = SERIAL_PORT_PATH
  ? createSerialBridge(SERIAL_PORT_PATH, SERIAL_BAUD_RATE)
  : undefined;

if (serialBridge) {
  const serialPortPath = SERIAL_PORT_PATH!;
  const serialEndpoint = createSerialEndpoint();
  endpoints.unshift(serialEndpoint);
  discoveredEndpoints.unshift({
    id: serialEndpoint.id,
    name: serialEndpoint.name,
    kind: serialEndpoint.type,
    address: serialPortPath,
    transport: 'serial',
    signal: 'strong',
    secure: false,
    capabilities: serialEndpoint.capabilities,
    lastSeenAt: now,
  });
  metricsByEndpointId[serialEndpoint.id] = createMetrics(
    serialEndpoint.id,
    'unknown',
    undefined,
    0,
    0,
    undefined,
    undefined,
  );
}

async function refreshNetworkDiscovery() {
  const candidates = buildLanCandidates();
  const scanned = await Promise.all(candidates.map((address) => probeNetworkEndpoint(address)));
  const found = scanned.filter((item): item is NonNullable<typeof item> => Boolean(item));
  const foundIds = new Set(found.map((item) => item.id));

  discoveredNetworkTargets.clear();

  for (const endpointId of [...networkSessions.keys()]) {
    if (!foundIds.has(endpointId)) {
      disconnectNetworkEndpoint(endpointId);
    }
  }

  const serialDiscovered = discoveredEndpoints.filter((item) => item.transport === 'serial');
  discoveredEndpoints.splice(0, discoveredEndpoints.length, ...serialDiscovered);

  const serialEndpoints = endpoints.filter((item) => item.tags.includes('serial'));
  endpoints.splice(0, endpoints.length, ...serialEndpoints);

  for (const endpoint of found) {
    discoveredNetworkTargets.set(endpoint.id, {
      address: endpoint.host,
      websocketPort: endpoint.websocketPort,
    });

    const connected = await connectNetworkEndpoint(endpoint.id);

    discoveredEndpoints.push({
      id: endpoint.id,
      name: resolveEndpointName(endpoint.id, endpoint.name),
      kind: endpoint.kind,
      address: `${endpoint.host}:${endpoint.websocketPort}`,
      transport: 'websocket',
      signal: 'strong',
      secure: false,
      capabilities: endpoint.capabilities,
      lastSeenAt: new Date().toISOString(),
    });

    endpoints.push({
      id: endpoint.id,
      name: resolveEndpointName(endpoint.id, endpoint.name),
      type: endpoint.kind,
      status: connected ? 'online' : 'warning',
      location: endpoint.host,
      firmwareVersion: endpoint.firmwareVersion,
      protocolVersion: '1.0',
      lastSeenAt: new Date().toISOString(),
      createdAt: new Date().toISOString(),
      capabilities: endpoint.capabilities,
      tags: ['network', endpoint.boardProfileId].filter((tag): tag is string => Boolean(tag)),
      boardProfileId: endpoint.boardProfileId,
    });

    metricsByEndpointId[endpoint.id] ??= createMetrics(
      endpoint.id,
      'unknown',
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    );
  }

  broadcast('endpoint.list', { endpoints });
}

async function probeNetworkEndpoint(address: string) {
  try {
    const response = await fetch(`http://${address}:${80}/iot-terminal/info`, {
      signal: AbortSignal.timeout(400),
    });

    if (!response.ok) return undefined;

    const payload = (await response.json()) as {
      id: string;
      name: string;
      kind: Device['type'];
      boardProfileId?: Device['boardProfileId'];
      firmwareVersion: string;
      websocketPort?: number;
      capabilities: Device['capabilities'];
    };

    if (!payload.id || !payload.name || !payload.kind) return undefined;

    return {
      ...payload,
      host: address,
      websocketPort: payload.websocketPort ?? 81,
    };
  } catch {
    return undefined;
  }
}

function buildLanCandidates() {
  const candidates = new Set<string>();

  for (const network of Object.values(networkInterfaces())) {
    for (const detail of network ?? []) {
      if (detail.family !== 'IPv4' || detail.internal) continue;
      const octets = detail.address.split('.');
      if (octets.length !== 4) continue;
      const prefix = `${octets[0]}.${octets[1]}.${octets[2]}`;
      for (let value = 1; value <= 254; value += 1) {
        const candidate = `${prefix}.${value}`;
        if (candidate !== detail.address) candidates.add(candidate);
      }
    }
  }

  return [...candidates];
}

async function connectNetworkEndpoint(endpointId: string) {
  if (networkSessions.has(endpointId)) return true;

  const target = discoveredNetworkTargets.get(endpointId);
  if (!target) return false;

  return await new Promise<boolean>((resolve) => {
    const socket = new WebSocket(`ws://${target.address}:${target.websocketPort}`);
    const openedAt = Date.now();

    socket.once('open', () => {
      networkSessions.set(endpointId, { socket, address: target.address, openedAt });
      resolve(true);
    });

    socket.on('message', (data) => {
      handleNetworkLine(endpointId, data.toString());
    });

    socket.once('error', () => {
      resolve(false);
    });

    socket.once('close', () => {
      const session = networkSessions.get(endpointId);
      if (session?.pending) {
        clearTimeout(session.pending.timer);
        session.pending.resolve(
          createErrorResult(
            session.pending.command,
            'network_disconnected',
            'Network session closed',
          ),
        );
      }
      networkSessions.delete(endpointId);
      updateNetworkEndpointState(endpointId, 'offline');
    });
  });
}

function disconnectNetworkEndpoint(endpointId: string) {
  const session = networkSessions.get(endpointId);
  if (!session) return;
  session.socket.close();
  networkSessions.delete(endpointId);
  updateNetworkEndpointState(endpointId, 'offline');
}

async function sendNetworkCommand(command: EndpointCommand) {
  const session = networkSessions.get(command.endpointId);
  if (!session || session.socket.readyState !== WebSocket.OPEN) {
    return createErrorResult(command, 'network_unavailable', 'Network endpoint is not connected');
  }

  if (session.pending) {
    return createErrorResult(command, 'network_busy', 'Another network command is still pending');
  }

  return await new Promise<EndpointCommandResult>((resolve) => {
    const timer = setTimeout(() => {
      const active = networkSessions.get(command.endpointId);
      if (!active?.pending || active.pending.command.id !== command.id) return;
      active.pending = undefined;
      resolve({
        commandId: command.id,
        endpointId: command.endpointId,
        name: command.name,
        status: 'timeout',
        message: `Network command timed out: ${command.name}`,
        completedAt: new Date().toISOString(),
      });
    }, 3000);

    session.pending = { command, resolve, timer };
    session.socket.send(serializeCommand(command));
  });
}

function handleNetworkLine(endpointId: string, rawLine: string) {
  const line = rawLine.trim();
  if (!line) return;

  const session = networkSessions.get(endpointId);
  const openedAt = session?.openedAt ?? Date.now();

  if (line.startsWith('READY ')) {
    updateNetworkEndpointState(endpointId, 'online');
    updateNetworkMetrics(endpointId, { health: 'nominal' }, openedAt);
    return;
  }

  if (line.startsWith('STATUS ')) {
    updateNetworkMetrics(endpointId, parseStatusLine(endpointId, line), openedAt);
    if (session?.pending?.command.name === 'telemetry.getSnapshot') {
      clearTimeout(session.pending.timer);
      const { resolve, command } = session.pending;
      session.pending = undefined;
      resolve({
        commandId: command.id,
        endpointId: command.endpointId,
        name: command.name,
        status: 'success',
        message: line,
        completedAt: new Date().toISOString(),
      });
    }
    return;
  }

  if (line.startsWith('OK ') || line.startsWith('ERR ')) {
    if (!session?.pending) return;

    clearTimeout(session.pending.timer);
    const { resolve, command } = session.pending;
    session.pending = undefined;

    if (command.name === 'led.toggle') {
      const current = metricsByEndpointId[endpointId];
      updateNetworkMetrics(endpointId, { ledOn: !current?.ledOn }, openedAt);
    }

    if (command.name === 'led.set') {
      updateNetworkMetrics(
        endpointId,
        { ledOn: Boolean((command.payload as { on?: boolean } | undefined)?.on) },
        openedAt,
      );
    }

    if (command.name === 'esp32.lcd.clear') {
      updateNetworkMetrics(endpointId, { lcdText: '', lcdBacklightOn: false }, openedAt);
    }

    if (command.name === 'esp32.lcd.print') {
      updateNetworkMetrics(
        endpointId,
        {
          lcdText: String(
            (command.payload as { text?: string } | undefined)?.text ?? 'Hello from Terminal',
          ),
          lcdBacklightOn: true,
        },
        openedAt,
      );
    }

    resolve({
      commandId: command.id,
      endpointId: command.endpointId,
      name: command.name,
      status: line.startsWith('OK ') ? 'success' : 'error',
      message: line,
      errorCode: line.startsWith('ERR ') ? 'network_command_error' : undefined,
      completedAt: new Date().toISOString(),
    });
  }
}

function updateNetworkEndpointState(endpointId: string, status: Device['status']) {
  const endpoint = endpoints.find((item) => item.id === endpointId);
  if (!endpoint) return;
  endpoint.status = status;
  endpoint.lastSeenAt = new Date().toISOString();
  broadcast('endpoint.list', { endpoints });
}

function updateNetworkMetrics(
  endpointId: string,
  partial: Partial<EndpointMetrics>,
  openedAt: number,
) {
  const current =
    metricsByEndpointId[endpointId] ??
    createMetrics(endpointId, 'unknown', undefined, 0, undefined, undefined, undefined);
  metricsByEndpointId[endpointId] = {
    ...current,
    ...partial,
    deviceId: endpointId,
    timestamp: new Date().toISOString(),
    uptimeSec: Math.max(0, Math.floor((Date.now() - openedAt) / 1000)),
  };
  broadcast('endpoint.metrics', { endpointId, metrics: metricsByEndpointId[endpointId] });
}

function isDiscoveredNetworkEndpoint(endpointId: string) {
  return discoveredNetworkTargets.has(endpointId);
}

server.on('connection', (socket) => {
  send(socket, 'server.hello', { name: 'iot-terminal-mock-server', version: '0.1.0' });
  send(socket, 'endpoint.list', { endpoints });

  socket.on('message', (data) => {
    void handleMessage(socket, data.toString());
  });
});

setInterval(() => {
  for (const metrics of Object.values(metricsByEndpointId)) {
    if (typeof metrics.latencyMs === 'number') metrics.latencyMs += randomDelta(2);
    if (typeof metrics.packetLossPct === 'number') {
      metrics.packetLossPct = Math.max(0, metrics.packetLossPct + randomDelta(0.1));
    }
    metrics.timestamp = new Date().toISOString();
    broadcast('endpoint.metrics', { endpointId: metrics.deviceId, metrics });
  }
}, 2000);

console.log(`Mock WebSocket server listening on ws://localhost:${PORT}`);
if (serialBridge) {
  console.log(`Serial bridge enabled for ${SERIAL_PORT_PATH} @ ${SERIAL_BAUD_RATE}`);
}

async function handleMessage(socket: WebSocket, raw: string) {
  const message = parseMessage(raw);

  if (!message) {
    send(socket, 'error', { code: 'invalid_json', message: 'Invalid JSON message' });
    return;
  }

  if (message.type === 'endpoint.list') {
    send(socket, 'endpoint.list', { endpoints });
    return;
  }

  if (message.type === 'endpoint.scan.result') {
    await refreshNetworkDiscovery();
    send(socket, 'endpoint.scan.result', { endpoints: discoveredEndpoints });
    return;
  }

  if (message.type === 'connection.open') {
    const endpointId = readEndpointId(message.payload);
    const endpoint = endpoints.find((item) => item.id === endpointId);

    if (!endpoint) {
      send(socket, 'error', {
        code: 'endpoint_not_found',
        message: `Endpoint not found: ${endpointId}`,
      });
      return;
    }

    endpoint.status = 'online';
    endpoint.lastSeenAt = new Date().toISOString();
    if (endpointId !== SERIAL_ENDPOINT_ID) {
      const connected = await connectNetworkEndpoint(endpointId);
      if (!connected) {
        send(socket, 'error', {
          code: 'connection_failed',
          message: `Unable to open network session for ${endpointId}`,
        });
        endpoint.status = 'warning';
        return;
      }
    }
    send(socket, 'connection.open', {
      endpointId,
      session: {
        endpointId,
        state: 'connected',
        transport: endpointId === SERIAL_ENDPOINT_ID ? 'serial' : 'websocket',
        address: discoveredEndpoints.find((item) => item.id === endpointId)?.address,
        connectedAt: new Date().toISOString(),
      },
    });
    broadcast('endpoint.list', { endpoints });
    return;
  }

  if (message.type === 'connection.closed') {
    const endpointId = readEndpointId(message.payload);
    const endpoint = endpoints.find((item) => item.id === endpointId);

    if (endpoint) {
      endpoint.status = 'offline';
      endpoint.lastSeenAt = new Date().toISOString();
    }

    if (endpointId !== SERIAL_ENDPOINT_ID) {
      disconnectNetworkEndpoint(endpointId);
    }

    send(socket, 'connection.closed', {
      endpointId,
      session: {
        endpointId,
        state: 'disconnected',
        transport: 'websocket',
      },
    });
    broadcast('endpoint.list', { endpoints });
    return;
  }

  if (message.type === 'command.send') {
    const command = readCommand(message.payload);

    if (!command) {
      send(socket, 'error', { code: 'invalid_command', message: 'Invalid command payload' });
      return;
    }

    const result =
      serialBridge && command.endpointId === SERIAL_ENDPOINT_ID
        ? await serialBridge.sendCommand(command)
        : networkSessions.has(command.endpointId)
          ? await sendNetworkCommand(command)
          : isDiscoveredNetworkEndpoint(command.endpointId)
            ? createErrorResult(
                command,
                'network_not_connected',
                `Endpoint is discovered but not connected: ${command.endpointId}`,
              )
            : applyCommand(command);
    send(socket, 'command.result', {
      result,
      metrics: metricsByEndpointId[command.endpointId],
    });
    broadcast('endpoint.metrics', {
      endpointId: command.endpointId,
      metrics: metricsByEndpointId[command.endpointId],
    });
  }
}

function createSerialEndpoint(): Device {
  return {
    id: SERIAL_ENDPOINT_ID,
    name: resolveEndpointName(SERIAL_ENDPOINT_ID, SERIAL_ENDPOINT_NAME),
    type: 'esp32',
    status: 'offline',
    location: 'USB Serial Bridge',
    firmwareVersion: 'serial-bridge',
    protocolVersion: '1.0',
    lastSeenAt: now,
    createdAt: now,
    capabilities: ['device.ping', 'telemetry.getSnapshot', 'led.toggle', 'led.set'],
    tags: ['serial', 'real-device', 'esp32'],
    boardProfileId: SERIAL_BOARD_PROFILE_ID,
  };
}

function readEndpointAliases() {
  if (!existsSync(ENDPOINT_ALIAS_PATH)) return {} as Record<string, string>;

  try {
    return JSON.parse(readFileSync(ENDPOINT_ALIAS_PATH, 'utf8')) as Record<string, string>;
  } catch {
    return {} as Record<string, string>;
  }
}

function resolveEndpointName(endpointId: string, fallbackName: string) {
  return endpointAliases[endpointId] ?? fallbackName;
}

function createSerialBridge(path: string, baudRate: number) {
  const port = new SerialPort({ path, baudRate, autoOpen: true });
  let buffer = '';
  let openedAt = Date.now();
  let pending:
    | {
        command: EndpointCommand;
        resolve: (result: EndpointCommandResult) => void;
        timer: NodeJS.Timeout;
      }
    | undefined;

  port.on('open', () => {
    openedAt = Date.now();
    updateSerialEndpointState('online');
    console.log(`Serial bridge connected to ${path}`);
  });

  port.on('close', () => {
    updateSerialEndpointState('offline');
    failPending('Serial connection closed');
    console.warn(`Serial bridge disconnected from ${path}`);
  });

  port.on('error', (error) => {
    updateSerialEndpointState('error');
    failPending(error.message);
    console.warn(`Serial bridge error: ${error.message}`);
  });

  port.on('data', (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      handleSerialLine(line.trim());
    }
  });

  return {
    async sendCommand(command: EndpointCommand) {
      if (!port.isOpen) {
        return createErrorResult(command, 'serial_unavailable', `Serial port not open: ${path}`);
      }

      if (pending) {
        return createErrorResult(command, 'serial_busy', 'Another serial command is still pending');
      }

      const encoded = `${serializeCommand(command)}\n`;

      return await new Promise<EndpointCommandResult>((resolve) => {
        const timer = setTimeout(() => {
          if (!pending || pending.command.id !== command.id) return;
          pending = undefined;
          resolve({
            commandId: command.id,
            endpointId: command.endpointId,
            name: command.name,
            status: 'timeout',
            message: `Serial command timed out: ${command.name}`,
            completedAt: new Date().toISOString(),
          });
        }, 3000);

        pending = { command, resolve, timer };
        port.write(encoded, (error) => {
          if (!error) return;
          if (!pending || pending.command.id !== command.id) return;
          clearTimeout(pending.timer);
          pending = undefined;
          resolve(createErrorResult(command, 'serial_write_failed', error.message));
        });
      });
    },
  };

  function handleSerialLine(line: string) {
    if (!line) return;

    console.log(`[serial] ${line}`);

    if (line.startsWith('READY ')) {
      updateSerialEndpointState('online');
      updateSerialMetrics({ health: 'nominal' }, openedAt);
      return;
    }

    if (line.startsWith('STATUS ')) {
      updateSerialMetrics(parseStatusLine(SERIAL_ENDPOINT_ID, line), openedAt);
      if (pending?.command.name === 'telemetry.getSnapshot') {
        resolvePending({
          commandId: pending.command.id,
          endpointId: pending.command.endpointId,
          name: pending.command.name,
          status: 'success',
          message: line,
          completedAt: new Date().toISOString(),
        });
      }
      return;
    }

    if (line.startsWith('OK ')) {
      const command = pending?.command;

      if (command?.name === 'led.toggle') {
        const current = metricsByEndpointId[command.endpointId];
        updateSerialMetrics({ ledOn: !current?.ledOn }, openedAt);
      }

      if (command?.name === 'led.set') {
        updateSerialMetrics(
          { ledOn: Boolean((command.payload as { on?: boolean } | undefined)?.on) },
          openedAt,
        );
      }

      resolvePending(
        command
          ? {
              commandId: command.id,
              endpointId: command.endpointId,
              name: command.name,
              status: 'success',
              message: line,
              completedAt: new Date().toISOString(),
            }
          : undefined,
      );
      return;
    }

    if (line.startsWith('ERR ')) {
      const command = pending?.command;
      resolvePending(
        command
          ? {
              commandId: command.id,
              endpointId: command.endpointId,
              name: command.name,
              status: 'error',
              message: line,
              errorCode: 'serial_command_error',
              completedAt: new Date().toISOString(),
            }
          : undefined,
      );
      return;
    }

    if (line.startsWith('LCD_TEXT ')) {
      updateSerialMetrics(
        { lcdText: line.slice('LCD_TEXT '.length), lcdBacklightOn: true },
        openedAt,
      );
      return;
    }

    if (line === 'LCD_CLEAR') {
      updateSerialMetrics({ lcdText: '', lcdBacklightOn: false }, openedAt);
    }
  }

  function resolvePending(result?: EndpointCommandResult) {
    if (!pending || !result) return;
    clearTimeout(pending.timer);
    const { resolve } = pending;
    pending = undefined;
    resolve(result);
  }

  function failPending(message: string) {
    if (!pending) return;
    clearTimeout(pending.timer);
    const { command, resolve } = pending;
    pending = undefined;
    resolve(createErrorResult(command, 'serial_disconnected', message));
  }
}

function applyCommand(command: EndpointCommand): EndpointCommandResult {
  const metrics = metricsByEndpointId[command.endpointId];
  let message = `${command.name} success`;

  if (metrics) {
    if (command.name === 'led.toggle') {
      metrics.ledOn = !metrics.ledOn;
      message = 'LED toggled';
    }

    if (command.name === 'led.set') {
      const on = Boolean((command.payload as { on?: boolean } | undefined)?.on);
      metrics.ledOn = on;
      message = `LED set ${on ? 'ON' : 'OFF'}`;
    }

    if (command.name === 'esp32.lcd.clear') {
      metrics.lcdText = '';
      message = 'LCD cleared';
    }

    if (command.name === 'esp32.lcd.print') {
      const text = String(
        (command.payload as { text?: string } | undefined)?.text ?? 'Hello from Terminal',
      );
      metrics.lcdText = text;
      metrics.lcdBacklightOn = true;
      message = `LCD printed: ${text}`;
    }

    metrics.timestamp = new Date().toISOString();
  }

  return {
    commandId: command.id,
    endpointId: command.endpointId,
    name: command.name,
    status: 'success',
    message,
    completedAt: new Date().toISOString(),
  };
}

function serializeCommand(command: EndpointCommand) {
  if (command.name === 'led.set') {
    const on = Boolean((command.payload as { on?: boolean } | undefined)?.on);
    return `led.set ${on ? 'on' : 'off'}`;
  }

  if (command.name === 'esp32.lcd.print') {
    const text = String((command.payload as { text?: string } | undefined)?.text ?? '').trim();
    return text ? `esp32.lcd.print ${text}` : 'esp32.lcd.print';
  }

  return command.name;
}

function createErrorResult(
  command: EndpointCommand,
  errorCode: string,
  message: string,
): EndpointCommandResult {
  return {
    commandId: command.id,
    endpointId: command.endpointId,
    name: command.name,
    status: 'error',
    message,
    errorCode,
    completedAt: new Date().toISOString(),
  };
}

function updateSerialEndpointState(status: Device['status']) {
  const endpoint = endpoints.find((item) => item.id === SERIAL_ENDPOINT_ID);
  const discovered = discoveredEndpoints.find((item) => item.id === SERIAL_ENDPOINT_ID);
  const timestamp = new Date().toISOString();

  if (endpoint) {
    endpoint.status = status;
    endpoint.lastSeenAt = timestamp;
  }

  if (discovered) {
    discovered.lastSeenAt = timestamp;
  }

  broadcast('endpoint.list', { endpoints });
}

function updateSerialMetrics(partial: Partial<EndpointMetrics>, openedAt: number) {
  const current =
    metricsByEndpointId[SERIAL_ENDPOINT_ID] ??
    createMetrics(SERIAL_ENDPOINT_ID, 'unknown', undefined, 0, 0, undefined, undefined);
  metricsByEndpointId[SERIAL_ENDPOINT_ID] = {
    ...current,
    ...partial,
    deviceId: SERIAL_ENDPOINT_ID,
    health: partial.health ?? current.health ?? 'nominal',
    uptimeSec: Math.max(0, Math.floor((Date.now() - openedAt) / 1000)),
    timestamp: new Date().toISOString(),
  };
  broadcast('endpoint.metrics', {
    endpointId: SERIAL_ENDPOINT_ID,
    metrics: metricsByEndpointId[SERIAL_ENDPOINT_ID],
  });
}

function parseStatusLine(endpointId: string, line: string): Partial<EndpointMetrics> {
  const partial: Partial<EndpointMetrics> = { health: 'nominal' };
  const profileMatch = line.match(/profile=([^\s]+)/);
  const ledMatch = line.match(/led=(on|off)/);
  const rssiMatch = line.match(/rssi=(-?\d+)/);
  const uptimeMatch = line.match(/uptime=(\d+)/);
  const lcdMatch = line.match(/lcd=(\d+)x(\d+)/);
  const lcdTextMatch = line.match(/lcdText=(.*)$/);

  if (profileMatch) {
    const endpoint = endpoints.find((item) => item.id === endpointId);
    if (endpoint && endpoint.boardProfileId !== profileMatch[1]) {
      endpoint.boardProfileId = profileMatch[1] as Device['boardProfileId'];
    }
  }

  if (ledMatch) {
    partial.ledOn = ledMatch[1] === 'on';
  }

  if (rssiMatch) {
    partial.rssiDbm = Number(rssiMatch[1]);
  }

  if (uptimeMatch) {
    partial.uptimeSec = Number(uptimeMatch[1]);
  }

  if (lcdMatch) {
    partial.lcdBacklightOn = true;
  }

  if (lcdTextMatch) {
    const lcdText = lcdTextMatch[1] ?? '';
    partial.lcdText = lcdText;
    partial.lcdBacklightOn = lcdText.length > 0;
  }

  return partial;
}

function send<TPayload>(
  socket: WebSocket,
  type: Parameters<typeof createProtocolMessage<TPayload>>[0],
  payload: TPayload,
) {
  socket.send(JSON.stringify(createProtocolMessage(type, payload)));
}

function broadcast<TPayload>(
  type: Parameters<typeof createProtocolMessage<TPayload>>[0],
  payload: TPayload,
) {
  const encoded = JSON.stringify(createProtocolMessage(type, payload));
  for (const client of server.clients) {
    if (client.readyState === client.OPEN) client.send(encoded);
  }
}

function parseMessage(raw: string): ProtocolMessage | undefined {
  try {
    return JSON.parse(raw) as ProtocolMessage;
  } catch {
    return undefined;
  }
}

function readEndpointId(payload: unknown) {
  return typeof payload === 'object' && payload !== null && 'endpointId' in payload
    ? String((payload as { endpointId: unknown }).endpointId)
    : '';
}

function readCommand(payload: unknown): EndpointCommand | undefined {
  if (typeof payload !== 'object' || payload === null || !('command' in payload)) return undefined;
  return (payload as { command: EndpointCommand }).command;
}

function createMetrics(
  deviceId: string,
  health: EndpointMetrics['health'],
  latencyMs: number | undefined,
  uptimeSec: number | undefined,
  packetLossPct: number | undefined,
  throughputKbps: number | undefined,
  rssiDbm: number | undefined,
  lcdText?: string,
): EndpointMetrics {
  return {
    deviceId,
    timestamp: new Date().toISOString(),
    health,
    latencyMs,
    uptimeSec,
    packetLossPct,
    throughputKbps,
    rssiDbm,
    ledOn: false,
    lcdText,
    lcdBacklightOn: lcdText !== undefined,
    errorCode: null,
    warning: null,
  };
}

function randomDelta(range: number) {
  return (Math.random() - 0.5) * range;
}
