import React, { useEffect, useState } from 'react';
import { Box, Text } from 'ink';
import {
  TELEMETRY_DISPLAY_FIELDS,
  formatTelemetryValue,
  getEspBoardProfile,
  getTelemetryStatus,
  type DiscoveredEndpoint,
  type Device,
  type EndpointMetrics,
  type TerminalLogEntry,
} from '@iot-terminal/core';
import { logColor, statusColor, type QuickAction } from './presentation.js';

export function DirectoryView({
  connected,
  devices,
  selectedIndex,
  selectedDevice,
  selectedTelemetry,
  heroFields,
  wide,
}: {
  connected: boolean;
  devices: Device[];
  selectedIndex: number;
  selectedDevice: Device | undefined;
  selectedTelemetry: EndpointMetrics | undefined;
  heroFields: (typeof TELEMETRY_DISPLAY_FIELDS)[number][];
  wide: boolean;
}) {
  return (
    <Box marginTop={1} flexDirection={wide ? 'row' : 'column'}>
      <DeviceList devices={devices} selectedIndex={selectedIndex} />
      <Box
        flexDirection="column"
        marginLeft={wide ? 1 : 0}
        marginTop={wide ? 0 : 1}
        paddingX={2}
        paddingY={1}
        borderStyle="single"
        borderColor="gray"
        flexGrow={1}
      >
        <Box justifyContent="space-between">
          <Text bold color="white">
            {selectedDevice?.name ?? 'Waiting for endpoint'}
          </Text>
          <Text color={selectedDevice ? statusColor(selectedDevice.status) : 'yellow'}>
            {selectedDevice ? selectedDevice.status.toUpperCase() : 'AUTO DISCOVERY'}
          </Text>
        </Box>
        <Text dimColor>
          {selectedDevice
            ? `${selectedDevice.location ?? 'No location'} / ${selectedDevice.firmwareVersion}`
            : connected
              ? 'Gateway is online and discovery is already running in the background.'
              : 'Waiting for the local gateway to accept WebSocket connections.'}
        </Text>
        {selectedDevice ? (
          <Box marginTop={1} flexDirection={wide ? 'row' : 'column'}>
            <Box flexDirection="column" width={wide ? 36 : undefined}>
              <Text dimColor>Live Snapshot</Text>
              <TelemetryHero fields={heroFields} snapshot={selectedTelemetry} wide={wide} />
            </Box>
            <Box flexDirection="column" marginLeft={wide ? 4 : 0} marginTop={wide ? 0 : 1}>
              <Text dimColor>Link Details</Text>
              <TelemetryDetails snapshot={selectedTelemetry} />
            </Box>
          </Box>
        ) : (
          <EmptyDirectoryState connected={connected} wide={wide} />
        )}
      </Box>
    </Box>
  );
}

export function EndpointWorkspace({
  endpoint,
  metrics,
  wide,
  borderColor,
  signal,
  quickActions,
  selectedActionIndex,
}: {
  endpoint: Device | undefined;
  metrics: EndpointMetrics | undefined;
  wide: boolean;
  borderColor: 'cyan' | 'blue' | 'green' | 'yellow' | 'magenta' | 'gray';
  signal: string;
  quickActions: QuickAction[];
  selectedActionIndex: number;
}) {
  if (!endpoint) {
    return (
      <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={2} paddingY={1}>
        <Text dimColor>No endpoint selected.</Text>
      </Box>
    );
  }

  if (endpoint.type === 'esp32') {
    return (
      <Esp32Workspace
        endpoint={endpoint}
        metrics={metrics}
        wide={wide}
        borderColor={borderColor}
        signal={signal}
        quickActions={quickActions}
        selectedActionIndex={selectedActionIndex}
      />
    );
  }

  return (
    <GenericEndpointWorkspace endpoint={endpoint} metrics={metrics} borderColor={borderColor} />
  );
}

export function Header({ connected, pulseFrame }: { connected: boolean; pulseFrame: number }) {
  const signal = connected ? ['LIVE', 'SYNC', 'FLOW', 'LIVE'][pulseFrame % 4] : 'OFFLINE';

  return (
    <Box justifyContent="space-between">
      <Box>
        <Text bold color="white">
          IoT Terminal
        </Text>
        <Box marginLeft={3}>
          <Text dimColor>protocol 1.0</Text>
        </Box>
      </Box>
      <Box>
        <Text color={connected ? 'cyan' : 'yellow'}>{signal}</Text>
        <Box marginLeft={2}>
          <Text dimColor>{connected ? 'auto-discovery armed' : 'waiting for local server'}</Text>
        </Box>
      </Box>
    </Box>
  );
}

export function ConnectionPanel({
  connected,
  deviceCount,
  selectedDevice,
  activeSession,
}: {
  connected: boolean;
  deviceCount: number;
  selectedDevice: Device | undefined;
  activeSession?: { endpointId: string; state: string };
}) {
  return (
    <Box marginTop={1} borderStyle="single" borderColor={connected ? 'cyan' : 'gray'} paddingX={1}>
      <Box width={16}>
        <Text dimColor>Transport</Text>
      </Box>
      <Box width={18}>
        <Text color={connected ? 'green' : 'yellow'}>{connected ? 'WS CONNECTED' : 'WAITING'}</Text>
      </Box>
      <Box width={20}>
        <Text dimColor>Endpoints </Text>
        <Text>{deviceCount}</Text>
      </Box>
      <Box flexGrow={1}>
        <Text dimColor>Selected </Text>
        <Text>{selectedDevice?.name ?? 'None'}</Text>
      </Box>
      <Box width={24}>
        <Text dimColor>Session </Text>
        <Text>{activeSession?.state?.toUpperCase() ?? 'NONE'}</Text>
      </Box>
    </Box>
  );
}

export function ConnectionView({
  connected,
  discoveredEndpoints,
  selectedIndex,
  activeSession,
}: {
  connected: boolean;
  discoveredEndpoints: DiscoveredEndpoint[];
  selectedIndex: number;
  activeSession?: { endpointId: string; state: string };
}) {
  return (
    <Box
      marginTop={1}
      borderStyle="double"
      borderColor={connected ? 'cyan' : 'gray'}
      paddingX={2}
      paddingY={1}
      flexDirection="column"
    >
      <Text bold color="white">
        Network Discovery
      </Text>
      <Text dimColor>
        Discovery starts automatically on launch. This panel is for inspection, rescan, and manual
        connect/disconnect.
      </Text>
      <Box marginTop={1}>
        <Text dimColor>Status </Text>
        <Text color={connected ? 'green' : 'yellow'}>
          {connected ? 'AUTO DISCOVERY ACTIVE' : 'SERVER OFFLINE'}
        </Text>
      </Box>
      <Box>
        <Text dimColor>Discovery Result </Text>
        <Text>
          {discoveredEndpoints.length > 0
            ? `${discoveredEndpoints.length} endpoints discovered`
            : 'No endpoints discovered yet'}
        </Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text dimColor>Discovered Endpoints</Text>
        {discoveredEndpoints.length === 0 ? (
          <Box flexDirection="column">
            <Text dimColor>Wait for auto discovery or press S to force a rescan.</Text>
            <AutoDiscoveryLoader compact />
          </Box>
        ) : (
          discoveredEndpoints.map((endpoint, index) => (
            <ScannedEndpointRow
              key={endpoint.id}
              endpoint={endpoint}
              selected={index === selectedIndex}
              active={activeSession?.state === 'connected' && endpoint.id === activeSession.endpointId}
            />
          ))
        )}
      </Box>
    </Box>
  );
}

export function RecentLog({ logs }: { logs: TerminalLogEntry[] }) {
  return (
    <Box flexDirection="column" marginTop={1} borderStyle="single" borderColor="gray" paddingX={1}>
      <Text dimColor>Recent Log</Text>
      {logs.length === 0 ? <Text dimColor>No traffic yet.</Text> : null}
      {logs.map((log) => (
        <Text key={log.id} color={logColor(log.level)}>
          {log.timestamp} {log.message}
        </Text>
      ))}
    </Box>
  );
}

export function CommandInput({ value }: { value: string }) {
  return (
    <Box marginTop={1} borderStyle="double" borderColor="cyan" paddingX={1}>
      <Text color="cyan">Command </Text>
      <Text>› {value}</Text>
      <Text dimColor> Enter run + clear, Up/Down history, paste supported, Esc close</Text>
    </Box>
  );
}

export function RenameInput({ value }: { value: string }) {
  return (
    <Box marginTop={1} borderStyle="double" borderColor="yellow" paddingX={1}>
      <Text color="yellow">Rename </Text>
      <Text>› {value}</Text>
      <Text dimColor> Enter save, Esc cancel</Text>
    </Box>
  );
}

export function DirectoryShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={1}>
      <ShortcutItem label="Up/Down" description="Select" />
      <ShortcutItem label="Enter" description="Workspace" />
      <ShortcutItem label="C" description="Command" />
      <ShortcutItem label="E" description="Rename" />
      <ShortcutItem label="N" description="Discovery" />
      <ShortcutItem label="Q" description="Quit" last />
    </Box>
  );
}

export function ConnectionShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1}>
      <ShortcutItem label="S" description="Rescan" />
      <ShortcutItem label="Up/Down" description="Select" />
      <ShortcutItem label="Enter" description="Connect" />
      <ShortcutItem label="D" description="Disconnect" />
      <ShortcutItem label="E" description="Rename" />
      <ShortcutItem label="Esc" description="Close" last />
    </Box>
  );
}

export function WorkspaceShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1}>
      <ShortcutItem label="Up/Down" description="Action" />
      <ShortcutItem label="Enter" description="Run Action" />
      <ShortcutItem label="C" description="Manual Command" />
      <ShortcutItem label="E" description="Rename" />
      <ShortcutItem label="R" description="Snapshot" />
      <ShortcutItem label="Esc" description="Directory" />
      <ShortcutItem label="Q" description="Quit" last />
    </Box>
  );
}

export function HelpPanel() {
  return (
    <Box flexDirection="column" marginTop={1} borderStyle="single" paddingX={1}>
      <Text bold>Help</Text>
      <Text dimColor>
        Manual command mode stays open after Enter, but the input clears for the next command.
      </Text>
      <Text dimColor>
        Paste is supported. Use Up/Down in command mode to browse command history.
      </Text>
      <Text dimColor>
        Use Up/Down in the workspace to choose a system command, then Enter to run it.
      </Text>
      <Text dimColor>Press E to rename the selected endpoint directly in the terminal.</Text>
      <Text dimColor>
        Discovery now runs automatically on startup. Press N to inspect it, and press S there to
        rescan.
      </Text>
      <Text dimColor>
        Real devices are loaded from the WebSocket server instead of local fake endpoint data.
      </Text>
    </Box>
  );
}

function EmptyDirectoryState({ connected, wide }: { connected: boolean; wide: boolean }) {
  return (
    <Box marginTop={2} flexDirection={wide ? 'row' : 'column'}>
      <Box
        flexDirection="column"
        width={wide ? 44 : undefined}
        borderStyle="round"
        borderColor={connected ? 'cyan' : 'yellow'}
        paddingX={2}
        paddingY={1}
      >
        <Text bold color="white">
          {connected ? 'Discovery is active' : 'Gateway is offline'}
        </Text>
        <Text dimColor>
          {connected
            ? 'No endpoint is selected yet. The server is scanning and will publish devices here when they are reachable.'
            : 'The terminal is waiting for the local workspace gateway. Start the server and this view will recover automatically.'}
        </Text>
        <Box marginTop={1} flexDirection="column">
          <Text color={connected ? 'green' : 'yellow'}>
            {connected ? '1. Press N to inspect discovery results.' : '1. Keep pnpm dev running or start pnpm mock-server.'}
          </Text>
          <Text color="cyan">2. Press S in discovery view to rescan on demand.</Text>
          <Text color="white">3. Press Enter on a discovered endpoint to open its workspace.</Text>
        </Box>
      </Box>
      <Box
        flexDirection="column"
        marginLeft={wide ? 2 : 0}
        marginTop={wide ? 0 : 1}
        flexGrow={1}
        borderStyle="round"
        borderColor="gray"
        paddingX={2}
        paddingY={1}
      >
        <Text dimColor>Discovery Pipeline</Text>
        <DiscoveryStatusRow label="Gateway" value={connected ? 'LINKED' : 'WAITING'} color={connected ? 'green' : 'yellow'} />
        <DiscoveryStatusRow label="Registry" value={connected ? 'SYNCING' : 'STANDBY'} color={connected ? 'cyan' : 'gray'} />
        <DiscoveryStatusRow label="Endpoints" value={connected ? 'SCANNING LAN' : '0 ATTACHED'} color={connected ? 'magenta' : 'gray'} />
        <AutoDiscoveryLoader connected={connected} />
      </Box>
    </Box>
  );
}

function DiscoveryStatusRow({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color: 'green' | 'yellow' | 'cyan' | 'magenta' | 'gray';
}) {
  return (
    <Box marginTop={1} justifyContent="space-between">
      <Text dimColor>{label}</Text>
      <Text color={color}>{value}</Text>
    </Box>
  );
}

function Esp32Workspace({
  endpoint,
  metrics,
  wide,
  borderColor,
  signal,
  quickActions,
  selectedActionIndex,
}: {
  endpoint: Device;
  metrics: EndpointMetrics | undefined;
  wide: boolean;
  borderColor: 'cyan' | 'blue' | 'green' | 'yellow' | 'magenta' | 'gray';
  signal: string;
  quickActions: QuickAction[];
  selectedActionIndex: number;
}) {
  const boardProfile = getEspBoardProfile(endpoint.boardProfileId);
  const ledList = boardProfile?.leds ?? [];

  return (
    <Box marginTop={1} borderStyle="double" borderColor={borderColor} paddingX={2} paddingY={1} flexDirection="column">
      <Box justifyContent="space-between">
        <Text bold color="white">
          ESP Workspace / {endpoint.name}
        </Text>
        <Text color={borderColor}>{signal}</Text>
      </Box>
      <Box marginTop={1} flexDirection={wide ? 'row' : 'column'}>
        <Box flexDirection="column" width={wide ? 34 : undefined}>
          <Text dimColor>Board</Text>
          <Text>Profile {boardProfile?.label ?? 'Generic ESP'}</Text>
          <Text color={statusColor(endpoint.status)}>Status {endpoint.status.toUpperCase()}</Text>
          <Text>Firmware {endpoint.firmwareVersion}</Text>
          <Text>Location {endpoint.location ?? 'N/A'}</Text>
          <Text>Health {metrics?.health ?? 'unknown'}</Text>
        </Box>
        <Box flexDirection="column" marginLeft={wide ? 4 : 0} marginTop={wide ? 0 : 1}>
          <Text dimColor>Live Control</Text>
          <Text>LED {metrics?.ledOn ? 'ON' : 'OFF'}</Text>
          <Text>Latency {metrics?.latencyMs ? `${Math.round(metrics.latencyMs)} ms` : 'N/A'}</Text>
          <Text>Signal {metrics?.rssiDbm ? `${Math.round(metrics.rssiDbm)} dBm` : 'N/A'}</Text>
          <Text>Uptime {metrics?.uptimeSec ? `${Math.floor(metrics.uptimeSec)} s` : 'N/A'}</Text>
          <Text>LCD {metrics?.lcdText ?? 'N/A'}</Text>
        </Box>
      </Box>
      <Box marginTop={1} flexDirection={wide ? 'row' : 'column'}>
        <Box flexDirection="column" width={wide ? 42 : undefined}>
          <Text dimColor>System Commands</Text>
          {quickActions.length === 0 ? (
            <Text dimColor>No actions published by this endpoint.</Text>
          ) : (
            quickActions.map((action, index) => (
              <QuickActionRow key={action.id} action={action} selected={index === selectedActionIndex} />
            ))
          )}
        </Box>
        <Box flexDirection="column" marginLeft={wide ? 4 : 0} marginTop={wide ? 0 : 1}>
          <Text dimColor>Capabilities</Text>
          {ledList.map((led) => (
            <Text key={led.id}>
              {led.label} {led.pin === undefined ? 'pin TBD' : `GPIO${led.pin}`}{' '}
              {led.activeLow ? 'active-low' : ''}
            </Text>
          ))}
          <Text>Commands {endpoint.capabilities.join(' / ')}</Text>
          {boardProfile?.notes ? <Text dimColor>Note {boardProfile.notes}</Text> : null}
        </Box>
      </Box>
    </Box>
  );
}

function GenericEndpointWorkspace({
  endpoint,
  metrics,
  borderColor,
}: {
  endpoint: Device;
  metrics: EndpointMetrics | undefined;
  borderColor: 'cyan' | 'blue' | 'green' | 'yellow' | 'magenta' | 'gray';
}) {
  return (
    <Box marginTop={1} borderStyle="double" borderColor={borderColor} paddingX={2} paddingY={1} flexDirection="column">
      <Text bold color="white">
        {endpoint.type.toUpperCase()} Workspace / {endpoint.name}
      </Text>
      <Text>Status {endpoint.status.toUpperCase()}</Text>
      <Text>Health {metrics?.health ?? 'unknown'}</Text>
      <Text>Latency {metrics?.latencyMs ? `${Math.round(metrics.latencyMs)} ms` : 'N/A'}</Text>
    </Box>
  );
}

function ScannedEndpointRow({
  endpoint,
  selected,
  active,
}: {
  endpoint: DiscoveredEndpoint;
  selected: boolean;
  active: boolean;
}) {
  return (
    <Box>
      <Text color={selected ? 'cyan' : 'gray'}>{selected ? '>' : ' '}</Text>
      <Box marginLeft={1} width={22}>
        <Text bold={selected}>{endpoint.name}</Text>
      </Box>
      <Box width={18}>
        <Text>{endpoint.address}</Text>
      </Box>
      <Box width={12}>
        <Text color={active ? 'green' : 'gray'}>{active ? 'CONNECTED' : endpoint.transport.toUpperCase()}</Text>
      </Box>
      <Text dimColor>{endpoint.kind.toUpperCase()}</Text>
    </Box>
  );
}

function DeviceList({ devices, selectedIndex }: { devices: Device[]; selectedIndex: number }) {
  return (
    <Box flexDirection="column" width={38} borderStyle="single" borderColor="gray" paddingX={1} paddingY={1}>
      <Text dimColor>Endpoints</Text>
      {devices.length === 0 ? <Text dimColor>Waiting for WebSocket endpoint list...</Text> : null}
      {devices.map((device, index) => (
        <Box key={device.id}>
          <Text color={index === selectedIndex ? 'cyan' : undefined}>{index === selectedIndex ? '>' : ' '}</Text>
          <Box marginLeft={1} width={18}>
            <Text bold={index === selectedIndex}>{device.name}</Text>
          </Box>
          <Box width={10}>
            <Text color={statusColor(device.status)}>{device.status.toUpperCase()}</Text>
          </Box>
        </Box>
      ))}
    </Box>
  );
}

function TelemetryHero({
  fields,
  snapshot,
  wide,
}: {
  fields: (typeof TELEMETRY_DISPLAY_FIELDS)[number][];
  snapshot: EndpointMetrics | undefined;
  wide: boolean;
}) {
  return (
    <Box flexDirection={wide ? 'row' : 'column'} marginTop={1}>
      {fields.map((field) => {
        const value = formatTelemetryValue(snapshot, field);
        return (
          <Box key={field.key} flexDirection="column" marginRight={wide ? 5 : 0} marginBottom={wide ? 0 : 1}>
            <Text dimColor>{field.label}</Text>
            <Text bold color="white">
              {value}
            </Text>
            <Text color={value === 'N/A' ? 'gray' : 'green'}>{getTelemetryStatus(field.key, value)}</Text>
          </Box>
        );
      })}
    </Box>
  );
}

function TelemetryDetails({ snapshot }: { snapshot: EndpointMetrics | undefined }) {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>Throughput {snapshot?.throughputKbps ? `${Math.round(snapshot.throughputKbps)} kbps` : 'N/A'}</Text>
      <Text>CPU {snapshot?.cpuLoadPct ? `${Math.round(snapshot.cpuLoadPct)}%` : 'N/A'}</Text>
      <Text>Memory {snapshot?.memoryUsagePct ? `${Math.round(snapshot.memoryUsagePct)}%` : 'N/A'}</Text>
      <Text>Battery {snapshot?.batteryPct ? `${Math.round(snapshot.batteryPct)}%` : 'N/A'}</Text>
      <Text>Signal {snapshot?.rssiDbm ? `${Math.round(snapshot.rssiDbm)} dBm` : 'N/A'}</Text>
      <Text>Uptime {snapshot?.uptimeSec ? `${Math.floor(snapshot.uptimeSec / 60)}m` : 'N/A'}</Text>
      <Text>Warning {snapshot?.warning ?? 'None'}</Text>
    </Box>
  );
}

function QuickActionRow({ action, selected }: { action: QuickAction; selected: boolean }) {
  return (
    <Box>
      <Text color={selected ? action.accent : 'gray'}>{selected ? '>' : ' '}</Text>
      <Box marginLeft={1} width={14}>
        <Text bold={selected} color={selected ? action.accent : 'white'}>
          {action.label}
        </Text>
      </Box>
      <Box width={24}>
        <Text dimColor>{action.description}</Text>
      </Box>
      <Text color={selected ? action.accent : 'gray'}>{action.command}</Text>
    </Box>
  );
}

function ShortcutItem({
  label,
  description,
  last = false,
}: {
  label: string;
  description: string;
  last?: boolean;
}) {
  return (
    <Box marginRight={last ? 0 : 2}>
      <Text bold>{label}</Text>
      <Text dimColor> {description}</Text>
    </Box>
  );
}

function AutoDiscoveryLoader({
  compact = false,
  connected = true,
}: {
  compact?: boolean;
  connected?: boolean;
}) {
  const [frame, setFrame] = useState(0);
  const stages = ['[=   ]', '[==  ]', '[=== ]', '[ ===]', '[  ==]', '[   =]'];

  useEffect(() => {
    const interval = setInterval(() => {
      setFrame((current) => (current + 1) % stages.length);
    }, 120);

    return () => clearInterval(interval);
  }, [stages.length]);

  return (
    <Box flexDirection="column" alignItems={compact ? undefined : 'center'} paddingX={compact ? 0 : 1} marginTop={1}>
      <Text color={connected ? 'cyan' : 'yellow'} bold>
        {stages[frame]}
      </Text>
      <Text color="gray" dimColor>
        {connected ? 'Scanning reachable endpoints...' : 'Waiting for gateway handshake...'}
      </Text>
    </Box>
  );
}
