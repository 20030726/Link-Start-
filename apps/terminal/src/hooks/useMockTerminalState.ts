import { useCallback, useState } from 'react';
import type {
  ConnectionSession,
  DiscoveredEndpoint,
  EndpointCommandResult,
  TelemetrySnapshot,
  TerminalLogEntry,
  Device,
} from '@iot-terminal/core';

export type MockConnectionState = ConnectionSession & {
  targetName: string | null;
  targetIp: string | null;
};

export type DiscoveredDevice = DiscoveredEndpoint & {
  ip: string;
  type: 'esp32';
  lastSeen: string;
};

const now = new Date().toISOString();

const initialDevices: Device[] = [
  {
    id: 'esp32-xx5r69',
    name: 'ESP32-XX5R69',
    type: 'esp32',
    status: 'online',
    location: 'Bench 1',
    firmwareVersion: 'mock-0.1.0',
    protocolVersion: '1.0',
    lastSeenAt: now,
    createdAt: now,
    capabilities: ['device.ping', 'telemetry.getSnapshot', 'led.toggle', 'led.set'],
    tags: ['mock', 'esp32'],
    boardProfileId: 'esp32-xx5r69',
  },
  {
    id: 'esp8266-nodemcu-v3',
    name: 'NODEMCU-V3',
    type: 'esp32',
    status: 'online',
    location: 'Bench 2',
    firmwareVersion: 'mock-0.1.0',
    protocolVersion: '1.0',
    lastSeenAt: now,
    createdAt: now,
    capabilities: ['device.ping', 'telemetry.getSnapshot', 'led.toggle', 'led.set'],
    tags: ['mock', 'esp8266', 'nodemcu'],
    boardProfileId: 'esp8266mod-nodemcu-v3',
  },
  {
    id: 'esp32s3-touch-lcd',
    name: 'ESP32S3-LCD',
    type: 'esp32',
    status: 'offline',
    location: 'Bench 3',
    firmwareVersion: 'mock-0.1.0',
    protocolVersion: '1.0',
    lastSeenAt: now,
    createdAt: now,
    capabilities: [
      'device.ping',
      'telemetry.getSnapshot',
      'led.toggle',
      'led.set',
      'esp32.lcd.clear',
      'esp32.lcd.print',
    ],
    tags: ['mock', 'esp32s3', 'lcd'],
    boardProfileId: 'esp32s3-touch-lcd-1-47-m',
  },
];

const initialTelemetry: Record<string, TelemetrySnapshot> = {
  'esp32-xx5r69': createSnapshot('esp32-xx5r69', 'nominal', 18, 8040, 0.1, 128, -61),
  'esp8266-nodemcu-v3': createSnapshot('esp8266-nodemcu-v3', 'nominal', 22, 3920, 0.3, 96, -70),
  'esp32s3-touch-lcd': createSnapshot(
    'esp32s3-touch-lcd',
    'unknown',
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ),
};

const mockDiscoveredDevices: DiscoveredDevice[] = [
  {
    id: 'scan-esp32-xx5r69',
    name: 'ESP32-XX5R69',
    kind: 'esp32',
    ip: '192.168.1.41',
    address: '192.168.1.41',
    type: 'esp32',
    transport: 'websocket',
    signal: 'strong',
    secure: true,
    capabilities: [
      'device.ping',
      'telemetry.getSnapshot',
      'led.toggle',
      'led.set',
      'esp32.pin.read',
      'esp32.pin.write',
    ],
    lastSeenAt: now,
    lastSeen: 'now',
  },
  {
    id: 'scan-esp8266-nodemcu-v3',
    name: 'NODEMCU-V3',
    kind: 'esp32',
    ip: '192.168.1.57',
    address: '192.168.1.57',
    type: 'esp32',
    transport: 'websocket',
    signal: 'medium',
    secure: true,
    capabilities: ['device.ping', 'telemetry.getSnapshot', 'led.toggle', 'led.set'],
    lastSeenAt: now,
    lastSeen: '4s ago',
  },
  {
    id: 'scan-esp32s3-touch-lcd',
    name: 'ESP32S3-LCD',
    kind: 'esp32',
    ip: '192.168.1.88',
    address: '192.168.1.88',
    type: 'esp32',
    transport: 'websocket',
    signal: 'weak',
    secure: true,
    capabilities: [
      'device.ping',
      'telemetry.getSnapshot',
      'led.toggle',
      'led.set',
      'esp32.lcd.clear',
      'esp32.lcd.print',
    ],
    lastSeenAt: now,
    lastSeen: '12s ago',
  },
];

export function useMockTerminalState() {
  const [devices, setDevices] = useState(initialDevices);
  const [telemetryByDeviceId, setTelemetryByDeviceId] = useState(initialTelemetry);
  const [connection, setConnection] = useState<MockConnectionState>({
    endpointId: '',
    state: 'disconnected',
    targetIp: null,
    targetName: null,
    transport: 'mock',
  });
  const [scanStatus, setScanStatus] = useState<'idle' | 'complete'>('idle');
  const [discoveredDevices, setDiscoveredDevices] = useState<DiscoveredDevice[]>([]);
  const [logs, setLogs] = useState<TerminalLogEntry[]>([
    createLog('esp board registry ready'),
    createLog('led and lcd mock APIs loaded'),
    createLog('local endpoint registry ready'),
  ]);

  const appendLog = useCallback((entry: TerminalLogEntry) => {
    setLogs((current) => [entry, ...current].slice(0, 50));
  }, []);

  const refresh = useCallback(() => {
    setTelemetryByDeviceId((current) => {
      const next = { ...current };
      for (const snapshot of Object.values(next)) {
        if (typeof snapshot.latencyMs === 'number') snapshot.latencyMs += randomDelta(3);
        if (typeof snapshot.packetLossPct === 'number')
          snapshot.packetLossPct = Math.max(0, snapshot.packetLossPct + randomDelta(0.2));
        if (typeof snapshot.throughputKbps === 'number') snapshot.throughputKbps += randomDelta(32);
        if (typeof snapshot.rssiDbm === 'number') snapshot.rssiDbm += randomDelta(1);
        snapshot.timestamp = new Date().toISOString();
      }
      return next;
    });
    appendLog(createLog('endpoint status refreshed'));
  }, [appendLog]);

  const runMockCommand = useCallback(
    (deviceId: string, command: string): EndpointCommandResult => {
      const normalized = command.trim().toLowerCase();
      let commandName: EndpointCommandResult['name'] = 'device.ping';
      let message = `${command} success`;

      setTelemetryByDeviceId((current) => {
        const snapshot = current[deviceId];
        if (!snapshot) return current;

        if (normalized.includes('lcd.clear')) {
          commandName = 'esp32.lcd.clear';
          message = 'LCD cleared';
          return { ...current, [deviceId]: { ...snapshot, lcdText: '' } };
        }

        if (normalized.includes('lcd.print')) {
          commandName = 'esp32.lcd.print';
          const text = command.replace(/^.*lcd\.print\s*/i, '').trim() || 'Hello from Terminal';
          message = `LCD printed: ${text}`;
          return { ...current, [deviceId]: { ...snapshot, lcdText: text, lcdBacklightOn: true } };
        }

        if (normalized.includes('led.toggle')) {
          commandName = 'led.toggle';
          message = 'LED toggled';
          return { ...current, [deviceId]: { ...snapshot, ledOn: !snapshot.ledOn } };
        }

        if (normalized.includes('led.set')) {
          commandName = 'led.set';
          const nextValue = normalized.includes('on');
          message = `LED set ${nextValue ? 'ON' : 'OFF'}`;
          return { ...current, [deviceId]: { ...snapshot, ledOn: nextValue } };
        }

        return current;
      });

      const result: EndpointCommandResult = {
        commandId: `cmd-${Date.now()}`,
        endpointId: deviceId,
        name: commandName,
        status: 'success',
        message,
        completedAt: new Date().toISOString(),
      };

      appendLog(createLog(`mock command result: ${result.message}`, 'info', deviceId));
      return result;
    },
    [appendLog],
  );

  const scanNetwork = useCallback(() => {
    setScanStatus('complete');
    setDiscoveredDevices(mockDiscoveredDevices);
    appendLog(createLog(`scan complete: ${mockDiscoveredDevices.length} devices found`, 'info'));
  }, [appendLog]);

  const connectToDiscoveredDevice = useCallback(
    (device: DiscoveredDevice | undefined) => {
      if (!device) {
        appendLog(createLog('connection failed: no scanned device selected', 'error'));
        return;
      }

      setConnection({
        endpointId: device.id,
        state: 'connected',
        targetIp: device.ip,
        targetName: device.name,
        transport: 'websocket',
        address: device.address,
        connectedAt: new Date().toISOString(),
      });
      setDevices((current) =>
        current.map((item) =>
          item.name === device.name
            ? { ...item, status: 'online', lastSeenAt: new Date().toISOString() }
            : item,
        ),
      );
      appendLog(createLog(`connected to ${device.name} at ws://${device.ip}:81`, 'info'));
    },
    [appendLog],
  );

  const disconnect = useCallback(() => {
    setConnection((current) => {
      if (current.state === 'disconnected') {
        appendLog(createLog('no active external connection', 'warn'));
        return current;
      }

      const disconnectedName = current.targetName;

      setDevices((devices) =>
        devices.map((device) =>
          device.name === disconnectedName
            ? { ...device, status: 'offline', lastSeenAt: new Date().toISOString() }
            : device,
        ),
      );
      appendLog(
        createLog(`disconnected from ${current.targetName} ws://${current.targetIp}:81`, 'info'),
      );
      return {
        endpointId: '',
        state: 'disconnected',
        targetIp: null,
        targetName: null,
        transport: 'mock',
      };
    });
  }, [appendLog]);

  return {
    devices,
    telemetryByDeviceId,
    logs,
    connection,
    scanStatus,
    discoveredDevices,
    refresh,
    runMockCommand,
    scanNetwork,
    connectToDiscoveredDevice,
    disconnect,
  };
}

function createSnapshot(
  deviceId: string,
  health: TelemetrySnapshot['health'],
  latencyMs: number | undefined,
  uptimeSec: number | undefined,
  packetLossPct: number | undefined,
  throughputKbps: number | undefined,
  rssiDbm: number | undefined,
  warning?: string,
): TelemetrySnapshot {
  return {
    deviceId,
    timestamp: new Date().toISOString(),
    health,
    latencyMs,
    uptimeSec,
    packetLossPct,
    throughputKbps,
    cpuLoadPct: deviceId === 'edge-srv' ? 86 : undefined,
    memoryUsagePct: deviceId === 'edge-srv' ? 72 : undefined,
    batteryPct: deviceId === 'atlas-rbt' ? 64 : undefined,
    rssiDbm,
    ledOn: false,
    lcdText: deviceId === 'esp32s3-touch-lcd' ? 'Terminal Ready' : undefined,
    lcdBacklightOn: deviceId === 'esp32s3-touch-lcd' ? true : undefined,
    buttonPressed: false,
    errorCode: null,
    warning: warning ?? null,
  };
}

function createLog(
  message: string,
  level: TerminalLogEntry['level'] = 'info',
  deviceId?: string,
): TerminalLogEntry {
  return {
    id: `${Date.now()}-${Math.random()}`,
    timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
    level,
    message,
    deviceId,
  };
}

function randomDelta(range: number) {
  return (Math.random() - 0.5) * range;
}
