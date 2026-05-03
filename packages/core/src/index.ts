export type DeviceStatus = 'online' | 'offline' | 'warning' | 'error';

export type DeviceType =
  | 'esp32'
  | 'robot'
  | 'server'
  | 'satellite'
  | 'simulator'
  | 'sensor'
  | 'relay'
  | 'gateway'
  | 'unknown';

export type EndpointKind = DeviceType;

export type TransportKind =
  | 'mock'
  | 'serial'
  | 'tcp'
  | 'udp'
  | 'websocket'
  | 'radio'
  | 'satellite'
  | 'unknown';

export type EndpointHealth = 'nominal' | 'degraded' | 'critical' | 'unknown';

export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'disconnecting'
  | 'error';

export type CommandName =
  | 'device.ping'
  | 'device.getInfo'
  | 'telemetry.getSnapshot'
  | 'led.toggle'
  | 'led.set'
  | 'device.reboot'
  | 'esp32.pin.read'
  | 'esp32.pin.write'
  | 'esp32.serial.send'
  | 'esp32.lcd.clear'
  | 'esp32.lcd.print';

export type EspBoardProfileId =
  | 'esp32-xx5r69'
  | 'esp8266mod-nodemcu-v3'
  | 'esp32s3-touch-lcd-1-47-m';

export interface BoardLedCapability {
  id: string;
  label: string;
  pin?: number;
  activeLow?: boolean;
  controllable: boolean;
}

export interface BoardLcdCapability {
  id: string;
  label: string;
  width: number;
  height: number;
  driver?: string;
  controllable: boolean;
}

export interface EspBoardProfile {
  id: EspBoardProfileId;
  label: string;
  family: 'esp32' | 'esp8266' | 'esp32s3';
  transportDefaults: TransportKind[];
  leds: BoardLedCapability[];
  lcd?: BoardLcdCapability;
  notes?: string;
}

export interface Device {
  id: string;
  name: string;
  type: DeviceType;
  status: DeviceStatus;
  location?: string;
  firmwareVersion: string;
  protocolVersion: '1.0';
  lastSeenAt: string;
  createdAt: string;
  capabilities: CommandName[];
  tags: string[];
  boardProfileId?: EspBoardProfileId;
}

export interface TelemetrySnapshot {
  deviceId: string;
  timestamp: string;
  health?: EndpointHealth;
  latencyMs?: number;
  packetLossPct?: number;
  throughputKbps?: number;
  cpuLoadPct?: number;
  memoryUsagePct?: number;
  batteryPct?: number;
  temperatureC?: number;
  humidityPercent?: number;
  voltageV?: number;
  rssiDbm?: number;
  uptimeSec?: number;
  ledOn?: boolean;
  lcdText?: string;
  lcdBacklightOn?: boolean;
  buttonPressed?: boolean;
  errorCode?: string | null;
  warning?: string | null;
}

export type Endpoint = Device;

export type EndpointMetrics = TelemetrySnapshot;

export interface ConnectionSession {
  endpointId: string;
  state: ConnectionState;
  transport: TransportKind;
  address?: string;
  connectedAt?: string;
  lastMessageAt?: string;
  latencyMs?: number;
  error?: string;
}

export interface DiscoveredEndpoint {
  id: string;
  name: string;
  kind: EndpointKind;
  address: string;
  transport: TransportKind;
  signal?: 'strong' | 'medium' | 'weak' | 'unknown';
  secure?: boolean;
  capabilities: CommandName[];
  lastSeenAt: string;
}

export interface EndpointCommand<TPayload = Record<string, unknown>> {
  id: string;
  endpointId: string;
  name: CommandName;
  payload?: TPayload;
  createdAt: string;
}

export interface EndpointCommandResult<TData = unknown> {
  commandId: string;
  endpointId: string;
  name: CommandName;
  status: 'success' | 'error' | 'timeout';
  message: string;
  data?: TData;
  errorCode?: string;
  completedAt: string;
}

export interface EndpointDiscoveryProvider {
  scan(): Promise<DiscoveredEndpoint[]>;
}

export interface EndpointTransportClient {
  connect(endpoint: DiscoveredEndpoint): Promise<ConnectionSession>;
  disconnect(session: ConnectionSession): Promise<ConnectionSession>;
  sendCommand(command: EndpointCommand): Promise<EndpointCommandResult>;
  getMetrics(endpointId: string): Promise<EndpointMetrics | undefined>;
}

export type ProtocolMessageType =
  | 'server.hello'
  | 'endpoint.list'
  | 'endpoint.scan.result'
  | 'endpoint.metrics'
  | 'connection.open'
  | 'connection.closed'
  | 'command.send'
  | 'command.result'
  | 'error';

export interface ProtocolMessage<TPayload = unknown> {
  protocolVersion: '1.0';
  id: string;
  type: ProtocolMessageType;
  timestamp: string;
  payload: TPayload;
}

export interface ServerHelloPayload {
  name: string;
  version: string;
}

export interface EndpointListPayload {
  endpoints: Endpoint[];
}

export interface EndpointScanResultPayload {
  endpoints: DiscoveredEndpoint[];
}

export interface EndpointMetricsPayload {
  endpointId: string;
  metrics: EndpointMetrics;
}

export interface ConnectionOpenPayload {
  endpointId: string;
  session: ConnectionSession;
}

export interface ConnectionClosedPayload {
  endpointId: string;
  session: ConnectionSession;
}

export interface CommandSendPayload {
  command: EndpointCommand;
}

export interface CommandResultPayload {
  result: EndpointCommandResult;
  metrics?: EndpointMetrics;
}

export interface ProtocolErrorPayload {
  code: string;
  message: string;
}

export function createProtocolMessage<TPayload>(
  type: ProtocolMessageType,
  payload: TPayload,
): ProtocolMessage<TPayload> {
  return {
    protocolVersion: '1.0',
    id: `msg-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    type,
    timestamp: new Date().toISOString(),
    payload,
  };
}

export interface WorkspacePanelDefinition {
  id: string;
  title: string;
  fields?: string[];
  commands?: CommandName[];
}

export interface EndpointWorkspaceDefinition {
  kind: EndpointKind;
  title: string;
  panels: WorkspacePanelDefinition[];
}

export interface TerminalLogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  message: string;
  deviceId?: string;
}

export interface CommandDefinition {
  name: CommandName;
  label: string;
  description: string;
  dangerous?: boolean;
}

export interface ShortcutDefinition {
  key: string;
  label: string;
  description: string;
}

export interface TelemetryDisplayField {
  key: keyof Omit<TelemetrySnapshot, 'deviceId' | 'timestamp'>;
  label: string;
  unit?: string;
  precision?: number;
  priority: 'hero' | 'detail';
}

export const COMMAND_DEFINITIONS: CommandDefinition[] = [
  {
    name: 'device.ping',
    label: 'Ping',
    description: 'Check whether the selected device is reachable.',
  },
  {
    name: 'telemetry.getSnapshot',
    label: 'Refresh',
    description: 'Refresh the selected device telemetry snapshot.',
  },
  {
    name: 'led.toggle',
    label: 'Toggle LED',
    description: 'Toggle the selected device LED in mock state.',
  },
  {
    name: 'led.set',
    label: 'Set LED',
    description: 'Set a board LED on or off.',
  },
  {
    name: 'device.reboot',
    label: 'Reboot',
    description: 'Simulate a device reboot.',
    dangerous: true,
  },
  {
    name: 'esp32.pin.read',
    label: 'Read Pin',
    description: 'Read a GPIO pin from an ESP32 endpoint.',
  },
  {
    name: 'esp32.pin.write',
    label: 'Write Pin',
    description: 'Write a GPIO pin on an ESP32 endpoint.',
  },
  {
    name: 'esp32.serial.send',
    label: 'Serial Send',
    description: 'Send a serial-style message to an ESP32 endpoint.',
  },
  {
    name: 'esp32.lcd.clear',
    label: 'LCD Clear',
    description: 'Clear the LCD screen on a supported ESP board.',
  },
  {
    name: 'esp32.lcd.print',
    label: 'LCD Print',
    description: 'Print text to the LCD screen on a supported ESP board.',
  },
];

export const ESP_BOARD_PROFILES: EspBoardProfile[] = [
  {
    id: 'esp32-xx5r69',
    label: 'ESP32 XX5R69',
    family: 'esp32',
    transportDefaults: ['websocket', 'serial'],
    leds: [
      {
        id: 'builtin',
        label: 'Built-in LED',
        controllable: true,
      },
    ],
    notes:
      'GPIO pin is intentionally left configurable until the exact board LED pin is confirmed.',
  },
  {
    id: 'esp8266mod-nodemcu-v3',
    label: 'ESP8266MOD NodeMCU V3',
    family: 'esp8266',
    transportDefaults: ['websocket', 'serial'],
    leds: [
      {
        id: 'builtin',
        label: 'Built-in LED',
        pin: 2,
        activeLow: true,
        controllable: true,
      },
    ],
    notes: 'NodeMCU V3 built-in LED is commonly mapped to GPIO2/D4 and active-low.',
  },
  {
    id: 'esp32s3-touch-lcd-1-47-m',
    label: 'ESP32-S3 Touch LCD 1.47-M',
    family: 'esp32s3',
    transportDefaults: ['websocket', 'serial'],
    leds: [
      {
        id: 'backlight',
        label: 'LCD Backlight',
        controllable: true,
      },
    ],
    lcd: {
      id: 'main',
      label: '1.47 inch LCD',
      width: 320,
      height: 172,
      controllable: true,
    },
    notes: 'LCD driver and backlight GPIO should be confirmed from the exact module documentation.',
  },
];

export function getEspBoardProfile(id: EspBoardProfileId | undefined) {
  return ESP_BOARD_PROFILES.find((profile) => profile.id === id);
}

export const ESP32_WORKSPACE_DEFINITION: EndpointWorkspaceDefinition = {
  kind: 'esp32',
  title: 'ESP32 Workspace',
  panels: [
    {
      id: 'connection',
      title: 'Connection',
      fields: ['status', 'transport', 'address', 'firmwareVersion', 'uptimeSec', 'rssiDbm'],
    },
    {
      id: 'gpio',
      title: 'GPIO',
      fields: ['ledOn', 'buttonPressed'],
      commands: ['led.toggle', 'led.set', 'esp32.pin.read', 'esp32.pin.write'],
    },
    {
      id: 'display',
      title: 'Display',
      fields: ['lcdText', 'lcdBacklightOn'],
      commands: ['esp32.lcd.clear', 'esp32.lcd.print'],
    },
    {
      id: 'messages',
      title: 'Messages',
      commands: ['device.ping', 'esp32.serial.send', 'telemetry.getSnapshot'],
    },
  ],
};

export const GENERIC_WORKSPACE_DEFINITION: EndpointWorkspaceDefinition = {
  kind: 'unknown',
  title: 'Generic Endpoint Workspace',
  panels: [
    {
      id: 'status',
      title: 'Status',
      fields: ['health', 'latencyMs', 'uptimeSec', 'packetLossPct'],
    },
    {
      id: 'communication',
      title: 'Communication',
      fields: ['throughputKbps', 'lastSeenAt'],
      commands: ['device.ping', 'telemetry.getSnapshot'],
    },
  ],
};

export const SHORTCUT_DEFINITIONS: ShortcutDefinition[] = [
  { key: 'Up/Down', label: 'Select', description: 'Select an endpoint.' },
  { key: 'Enter', label: 'Open', description: 'Open the selected endpoint workspace.' },
  { key: 'N', label: 'Connect', description: 'Open endpoint discovery.' },
  { key: 'D', label: 'Disconnect', description: 'Close the active external connection.' },
  { key: 'R', label: 'Refresh', description: 'Refresh endpoint status.' },
  { key: 'C', label: 'Command', description: 'Open command input.' },
  { key: '?', label: 'Help', description: 'Toggle help.' },
  { key: 'Q', label: 'Quit', description: 'Exit terminal.' },
];

export const TELEMETRY_DISPLAY_FIELDS: TelemetryDisplayField[] = [
  { key: 'health', label: 'HEALTH', priority: 'hero' },
  { key: 'latencyMs', label: 'LATENCY', unit: 'ms', precision: 0, priority: 'hero' },
  { key: 'uptimeSec', label: 'UPTIME', unit: 's', precision: 0, priority: 'hero' },
  { key: 'packetLossPct', label: 'LOSS', unit: '%', precision: 1, priority: 'hero' },
  { key: 'throughputKbps', label: 'Throughput', unit: 'kbps', precision: 0, priority: 'detail' },
  { key: 'cpuLoadPct', label: 'CPU', unit: '%', precision: 0, priority: 'detail' },
  { key: 'memoryUsagePct', label: 'Memory', unit: '%', precision: 0, priority: 'detail' },
  { key: 'batteryPct', label: 'Battery', unit: '%', precision: 0, priority: 'detail' },
  { key: 'rssiDbm', label: 'Signal', unit: 'dBm', precision: 0, priority: 'detail' },
  { key: 'ledOn', label: 'LED', priority: 'detail' },
  { key: 'buttonPressed', label: 'Button', priority: 'detail' },
  { key: 'warning', label: 'Warning', priority: 'detail' },
  { key: 'errorCode', label: 'Error', priority: 'detail' },
];

export function formatTelemetryValue(
  snapshot: TelemetrySnapshot | undefined,
  field: TelemetryDisplayField,
): string {
  if (!snapshot) return 'N/A';

  const value = snapshot[field.key];

  if (value === undefined || value === null || value === '') return 'N/A';
  if (typeof value === 'boolean') return value ? 'ON' : 'OFF';
  if (typeof value === 'number') {
    const formatted =
      field.precision === undefined ? String(value) : value.toFixed(field.precision);
    return field.unit ? `${formatted} ${field.unit}` : formatted;
  }

  return String(value);
}

export function getTelemetryStatus(fieldKey: TelemetryDisplayField['key'], value: string): string {
  if (value === 'N/A') return 'NO DATA';
  if (fieldKey === 'health') return value.toUpperCase();
  if (fieldKey === 'latencyMs') return 'LINK';
  if (fieldKey === 'packetLossPct') return 'STABLE';
  if (fieldKey === 'uptimeSec') return 'ACTIVE';
  return 'NORMAL';
}

export {
  applyAliases,
  buildEndpointActionDefinitions,
  createEndpointCommandFromInput,
  getEndpointSignalLabel,
  resolveCommandName,
  resolveCommandPayload,
  sanitizeCommandInput,
  type EndpointActionDefinition,
} from './client-utils.js';
