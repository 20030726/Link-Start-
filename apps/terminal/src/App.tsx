import React, { useEffect, useMemo, useState } from 'react';
import { Box, Text, useApp, useInput, useStdout } from 'ink';
import {
  TELEMETRY_DISPLAY_FIELDS,
  createEndpointCommandFromInput,
  formatTelemetryValue,
  getEspBoardProfile,
  getTelemetryStatus,
  sanitizeCommandInput,
  type DiscoveredEndpoint,
  type Device,
  type EndpointMetrics,
  type TerminalLogEntry,
} from '@iot-terminal/core';
import {
  applyDeviceAliases,
  applyDiscoveredEndpointAliases,
  readEndpointAliases,
  writeEndpointAliases,
} from './endpointAliases.js';
import { useWebSocketTransport } from './hooks/useWebSocketTransport.js';
import {
  buildQuickActions,
  getWorkspaceBorderColor,
  getWorkspaceSignal,
  logColor,
  statusColor,
  type QuickAction,
} from './presentation.js';

type ViewMode = 'directory' | 'workspace';
type InputMode = 'normal' | 'command' | 'connection' | 'rename';

export function App() {
  const { exit } = useApp();
  const { stdout } = useStdout();
  const [viewMode, setViewMode] = useState<ViewMode>('directory');
  const [inputMode, setInputMode] = useState<InputMode>('normal');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [selectedActionIndex, setSelectedActionIndex] = useState(0);
  const [selectedScanIndex, setSelectedScanIndex] = useState(0);
  const [commandInput, setCommandInput] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [commandHistoryIndex, setCommandHistoryIndex] = useState<number | null>(null);
  const [draftCommandInput, setDraftCommandInput] = useState('');
  const [renameInput, setRenameInput] = useState('');
  const [endpointAliases, setEndpointAliases] = useState<Record<string, string>>(() =>
    readEndpointAliases(),
  );
  const [showHelp, setShowHelp] = useState(false);
  const [pulseFrame, setPulseFrame] = useState(0);
  const webSocketTransport = useWebSocketTransport();

  const width = stdout.columns || 80;
  const wide = width >= 110;
  const activeDevices = useMemo(
    () => applyDeviceAliases(webSocketTransport.endpoints, endpointAliases),
    [endpointAliases, webSocketTransport.endpoints],
  );
  const activeLogs = webSocketTransport.logs;
  const discoveredEndpoints = useMemo(
    () => applyDiscoveredEndpointAliases(webSocketTransport.discoveredEndpoints, endpointAliases),
    [endpointAliases, webSocketTransport.discoveredEndpoints],
  );
  const selectedDevice = activeDevices[selectedIndex] ?? activeDevices[0];
  const selectedDiscoveredEndpoint =
    discoveredEndpoints[selectedScanIndex] ?? discoveredEndpoints[0];
  const selectedTelemetry = selectedDevice
    ? webSocketTransport.metricsByEndpointId[selectedDevice.id]
    : undefined;
  const inputEnabled = Boolean(process.stdin.isTTY);

  const heroFields = useMemo(
    () => TELEMETRY_DISPLAY_FIELDS.filter((field) => field.priority === 'hero'),
    [],
  );

  const quickActions = useMemo(() => buildQuickActions(selectedDevice), [selectedDevice]);
  const workspaceBorderColor = getWorkspaceBorderColor(
    selectedDevice,
    selectedTelemetry,
    pulseFrame,
  );
  const workspaceSignal = getWorkspaceSignal(selectedDevice, selectedTelemetry, pulseFrame);
  const selectedRenameTarget =
    inputMode === 'connection' ? selectedDiscoveredEndpoint : selectedDevice;

  useEffect(() => {
    const timer = setInterval(() => {
      setPulseFrame((current) => (current + 1) % 8);
    }, 350);

    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setSelectedIndex((current) => {
      if (activeDevices.length === 0) return 0;
      return Math.min(current, activeDevices.length - 1);
    });
  }, [activeDevices.length]);

  useEffect(() => {
    setSelectedActionIndex((current) => {
      if (quickActions.length === 0) return 0;
      return Math.min(current, quickActions.length - 1);
    });
  }, [quickActions.length]);

  useEffect(() => {
    setSelectedScanIndex((current) => {
      if (discoveredEndpoints.length === 0) return 0;
      return Math.min(current, discoveredEndpoints.length - 1);
    });
  }, [discoveredEndpoints.length]);

  useInput(
    (input, key) => {
      if (inputMode === 'command') {
        if (key.escape) {
          setInputMode('normal');
          setCommandHistoryIndex(null);
          return;
        }

        if (key.return) {
          const nextCommand = commandInput.trim() || 'device.ping';

          if (!selectedDevice) {
            webSocketTransport.logEvent(
              'no endpoint selected: press N, then S to scan network devices first',
              'warn',
            );
            return;
          }

          setCommandHistory((current) =>
            [nextCommand, ...current.filter((item) => item !== nextCommand)].slice(0, 20),
          );
          setCommandHistoryIndex(null);
          setDraftCommandInput('');
          setCommandInput('');
          runCommand(webSocketTransport, selectedDevice, nextCommand);
          return;
        }

        if (key.upArrow) {
          if (commandHistory.length === 0) return;

          setCommandHistoryIndex((current) => {
            const nextIndex =
              current === null ? 0 : Math.min(current + 1, commandHistory.length - 1);
            setCommandInput(commandHistory[nextIndex] ?? '');
            return nextIndex;
          });
          return;
        }

        if (key.downArrow) {
          if (commandHistory.length === 0) return;

          setCommandHistoryIndex((current) => {
            if (current === null) return null;
            const nextIndex = current - 1;

            if (nextIndex < 0) {
              setCommandInput(draftCommandInput);
              return null;
            }

            setCommandInput(commandHistory[nextIndex] ?? '');
            return nextIndex;
          });
          return;
        }

        if (key.backspace || key.delete) {
          if (commandHistoryIndex !== null) setCommandHistoryIndex(null);
          setCommandInput((value) => {
            const nextValue = value.slice(0, -1);
            setDraftCommandInput(nextValue);
            return nextValue;
          });
          return;
        }

        const pasted = sanitizeCommandInput(input);
        if (pasted) {
          if (commandHistoryIndex !== null) setCommandHistoryIndex(null);
          setCommandInput((value) => {
            const nextValue = value + pasted;
            setDraftCommandInput(nextValue);
            return nextValue;
          });
        }
        return;
      }

      if (inputMode === 'rename') {
        if (key.escape) {
          setInputMode('normal');
          setRenameInput('');
          return;
        }

        if (key.return) {
          if (!selectedRenameTarget) {
            webSocketTransport.logEvent('no endpoint selected to rename', 'warn');
            return;
          }

          const nextName = renameInput.trim();
          if (!nextName) {
            webSocketTransport.logEvent('endpoint name cannot be empty', 'warn');
            return;
          }

          const nextAliases = { ...endpointAliases, [selectedRenameTarget.id]: nextName };
          writeEndpointAliases(nextAliases);
          setEndpointAliases(nextAliases);
          setRenameInput('');
          setInputMode('normal');
          webSocketTransport.logEvent(`renamed ${selectedRenameTarget.id} to ${nextName}`);
          return;
        }

        if (key.backspace || key.delete) {
          setRenameInput((value) => value.slice(0, -1));
          return;
        }

        const pasted = sanitizeCommandInput(input);
        if (pasted) setRenameInput((value) => value + pasted);
        return;
      }

      if (inputMode === 'connection') {
        if (key.escape) {
          setInputMode('normal');
          return;
        }

        if (input.toLowerCase() === 's') {
          webSocketTransport.scanEndpoints();
          return;
        }

        if (input.toLowerCase() === 'd') {
          const endpointId =
            webSocketTransport.activeSession?.endpointId ?? selectedDiscoveredEndpoint?.id;
          if (endpointId) webSocketTransport.disconnectEndpoint(endpointId);
          return;
        }

        if (input.toLowerCase() === 'e' && selectedDiscoveredEndpoint) {
          setRenameInput(selectedDiscoveredEndpoint.name);
          setInputMode('rename');
          return;
        }

        if (key.upArrow) {
          setSelectedScanIndex((value) => Math.max(0, value - 1));
          return;
        }

        if (key.downArrow) {
          setSelectedScanIndex((value) => Math.min(discoveredEndpoints.length - 1, value + 1));
          return;
        }

        if (key.return && selectedDiscoveredEndpoint) {
          webSocketTransport.connectEndpoint(selectedDiscoveredEndpoint.id);
        }
        return;
      }

      if (input.toLowerCase() === 'q' || (key.ctrl && input === 'c')) {
        exit();
        return;
      }

      if (input === '?') {
        setShowHelp((value) => !value);
        return;
      }

      if (input.toLowerCase() === 'n') {
        setInputMode('connection');
        return;
      }

      if (input.toLowerCase() === 'e' && selectedDevice) {
        setRenameInput(selectedDevice.name);
        setInputMode('rename');
        return;
      }

      if (viewMode === 'workspace') {
        if (key.escape) {
          setViewMode('directory');
          return;
        }

        if (input.toLowerCase() === 'c') {
          setDraftCommandInput(commandInput);
          setCommandHistoryIndex(null);
          setInputMode('command');
          return;
        }

        if (input.toLowerCase() === 'r') {
          if (selectedDevice)
            runCommand(webSocketTransport, selectedDevice, 'telemetry.getSnapshot');
          return;
        }

        if (key.upArrow) {
          setSelectedActionIndex((value) => Math.max(0, value - 1));
          return;
        }

        if (key.downArrow) {
          setSelectedActionIndex((value) => Math.min(quickActions.length - 1, value + 1));
          return;
        }

        if (key.return) {
          const action = quickActions[selectedActionIndex];
          if (selectedDevice && action) {
            setCommandInput(action.command);
            runCommand(webSocketTransport, selectedDevice, action.command);
          }
        }
        return;
      }

      if (input.toLowerCase() === 'c') {
        setDraftCommandInput(commandInput);
        setCommandHistoryIndex(null);
        setInputMode('command');
        return;
      }

      if (input.toLowerCase() === 'e' && selectedDevice) {
        setRenameInput(selectedDevice.name);
        setInputMode('rename');
        return;
      }

      if (key.return && selectedDevice) {
        setViewMode('workspace');
        return;
      }

      if (key.upArrow) {
        setSelectedIndex((value) => Math.max(0, value - 1));
        return;
      }

      if (key.downArrow) {
        setSelectedIndex((value) => Math.min(activeDevices.length - 1, value + 1));
      }
    },
    { isActive: inputEnabled },
  );

  return (
    <Box flexDirection="column" paddingX={1} paddingY={1}>
      <Header connected={webSocketTransport.connected} pulseFrame={pulseFrame} />
      <ConnectionPanel
        connected={webSocketTransport.connected}
        deviceCount={activeDevices.length}
        selectedDevice={selectedDevice}
        activeSession={webSocketTransport.activeSession}
      />
      {inputMode === 'connection' ? (
        <ConnectionView
          connected={webSocketTransport.connected}
          discoveredEndpoints={discoveredEndpoints}
          selectedIndex={selectedScanIndex}
          activeSession={webSocketTransport.activeSession}
        />
      ) : viewMode === 'workspace' ? (
        <EndpointWorkspace
          endpoint={selectedDevice}
          metrics={selectedTelemetry}
          wide={wide}
          borderColor={workspaceBorderColor}
          signal={workspaceSignal}
          quickActions={quickActions}
          selectedActionIndex={selectedActionIndex}
        />
      ) : (
        <DirectoryView
          connected={webSocketTransport.connected}
          devices={activeDevices}
          selectedIndex={selectedIndex}
          selectedDevice={selectedDevice}
          selectedTelemetry={selectedTelemetry}
          heroFields={heroFields}
          wide={wide}
        />
      )}
      <RecentLog logs={activeLogs.slice(0, wide ? 6 : 5)} />
      {inputMode === 'command' ? <CommandInput value={commandInput} /> : null}
      {inputMode === 'rename' ? <RenameInput value={renameInput} /> : null}
      {inputMode === 'connection' ? (
        <ConnectionShortcutBar />
      ) : viewMode === 'workspace' ? (
        <WorkspaceShortcutBar />
      ) : (
        <DirectoryShortcutBar />
      )}
      {showHelp ? <HelpPanel /> : null}
    </Box>
  );
}

function DirectoryView({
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
  heroFields: typeof TELEMETRY_DISPLAY_FIELDS;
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
        <DiscoveryStatusRow
          label="Gateway"
          value={connected ? 'LINKED' : 'WAITING'}
          color={connected ? 'green' : 'yellow'}
        />
        <DiscoveryStatusRow
          label="Registry"
          value={connected ? 'SYNCING' : 'STANDBY'}
          color={connected ? 'cyan' : 'gray'}
        />
        <DiscoveryStatusRow
          label="Endpoints"
          value={connected ? 'SCANNING LAN' : '0 ATTACHED'}
          color={connected ? 'magenta' : 'gray'}
        />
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

function EndpointWorkspace({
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
    <Box
      marginTop={1}
      borderStyle="double"
      borderColor={borderColor}
      paddingX={2}
      paddingY={1}
      flexDirection="column"
    >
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
              <QuickActionRow
                key={action.id}
                action={action}
                selected={index === selectedActionIndex}
              />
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
    <Box
      marginTop={1}
      borderStyle="double"
      borderColor={borderColor}
      paddingX={2}
      paddingY={1}
      flexDirection="column"
    >
      <Text bold color="white">
        {endpoint.type.toUpperCase()} Workspace / {endpoint.name}
      </Text>
      <Text>Status {endpoint.status.toUpperCase()}</Text>
      <Text>Health {metrics?.health ?? 'unknown'}</Text>
      <Text>Latency {metrics?.latencyMs ? `${Math.round(metrics.latencyMs)} ms` : 'N/A'}</Text>
    </Box>
  );
}

function Header({ connected, pulseFrame }: { connected: boolean; pulseFrame: number }) {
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

function ConnectionPanel({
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

function ConnectionView({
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
              active={
                activeSession?.state === 'connected' && endpoint.id === activeSession.endpointId
              }
            />
          ))
        )}
      </Box>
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
        <Text color={active ? 'green' : 'gray'}>
          {active ? 'CONNECTED' : endpoint.transport.toUpperCase()}
        </Text>
      </Box>
      <Text dimColor>{endpoint.kind.toUpperCase()}</Text>
    </Box>
  );
}

function DeviceList({ devices, selectedIndex }: { devices: Device[]; selectedIndex: number }) {
  return (
    <Box
      flexDirection="column"
      width={38}
      borderStyle="single"
      borderColor="gray"
      paddingX={1}
      paddingY={1}
    >
      <Text dimColor>Endpoints</Text>
      {devices.length === 0 ? <Text dimColor>Waiting for WebSocket endpoint list...</Text> : null}
      {devices.map((device, index) => (
        <Box key={device.id}>
          <Text color={index === selectedIndex ? 'cyan' : undefined}>
            {index === selectedIndex ? '>' : ' '}
          </Text>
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
  fields: typeof TELEMETRY_DISPLAY_FIELDS;
  snapshot: EndpointMetrics | undefined;
  wide: boolean;
}) {
  return (
    <Box flexDirection={wide ? 'row' : 'column'} marginTop={1}>
      {fields.map((field) => {
        const value = formatTelemetryValue(snapshot, field);
        return (
          <Box
            key={field.key}
            flexDirection="column"
            marginRight={wide ? 5 : 0}
            marginBottom={wide ? 0 : 1}
          >
            <Text dimColor>{field.label}</Text>
            <Text bold color="white">
              {value}
            </Text>
            <Text color={value === 'N/A' ? 'gray' : 'green'}>
              {getTelemetryStatus(field.key, value)}
            </Text>
          </Box>
        );
      })}
    </Box>
  );
}

function TelemetryDetails({ snapshot }: { snapshot: EndpointMetrics | undefined }) {
  return (
    <Box flexDirection="column" marginTop={1}>
      <Text>
        Throughput{' '}
        {snapshot?.throughputKbps ? `${Math.round(snapshot.throughputKbps)} kbps` : 'N/A'}
      </Text>
      <Text>CPU {snapshot?.cpuLoadPct ? `${Math.round(snapshot.cpuLoadPct)}%` : 'N/A'}</Text>
      <Text>
        Memory {snapshot?.memoryUsagePct ? `${Math.round(snapshot.memoryUsagePct)}%` : 'N/A'}
      </Text>
      <Text>Battery {snapshot?.batteryPct ? `${Math.round(snapshot.batteryPct)}%` : 'N/A'}</Text>
      <Text>Signal {snapshot?.rssiDbm ? `${Math.round(snapshot.rssiDbm)} dBm` : 'N/A'}</Text>
      <Text>Uptime {snapshot?.uptimeSec ? `${Math.floor(snapshot.uptimeSec / 60)}m` : 'N/A'}</Text>
      <Text>Warning {snapshot?.warning ?? 'None'}</Text>
    </Box>
  );
}

function RecentLog({ logs }: { logs: TerminalLogEntry[] }) {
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

function CommandInput({ value }: { value: string }) {
  return (
    <Box marginTop={1} borderStyle="double" borderColor="cyan" paddingX={1}>
      <Text color="cyan">Command </Text>
      <Text>› {value}</Text>
      <Text dimColor> Enter run + clear, Up/Down history, paste supported, Esc close</Text>
    </Box>
  );
}

function RenameInput({ value }: { value: string }) {
  return (
    <Box marginTop={1} borderStyle="double" borderColor="yellow" paddingX={1}>
      <Text color="yellow">Rename </Text>
      <Text>› {value}</Text>
      <Text dimColor> Enter save, Esc cancel</Text>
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
    <Box
      flexDirection="column"
      alignItems={compact ? undefined : 'center'}
      paddingX={compact ? 0 : 1}
      marginTop={1}
    >
      <Text color={connected ? 'cyan' : 'yellow'} bold>
        {stages[frame]}
      </Text>
      <Text color="gray" dimColor>
        {connected ? 'Scanning reachable endpoints...' : 'Waiting for gateway handshake...'}
      </Text>
    </Box>
  );
}

function DirectoryShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="gray" paddingX={1}>
      <Box marginRight={2}>
        <Text bold>Up/Down</Text>
        <Text dimColor> Select</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>Enter</Text>
        <Text dimColor> Workspace</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>C</Text>
        <Text dimColor> Command</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>E</Text>
        <Text dimColor> Rename</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>N</Text>
        <Text dimColor> Discovery</Text>
      </Box>
      <Box>
        <Text bold>Q</Text>
        <Text dimColor> Quit</Text>
      </Box>
    </Box>
  );
}

function ConnectionShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1}>
      <Box marginRight={2}>
        <Text bold>S</Text>
        <Text dimColor> Rescan</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>Up/Down</Text>
        <Text dimColor> Select</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>Enter</Text>
        <Text dimColor> Connect</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>D</Text>
        <Text dimColor> Disconnect</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>E</Text>
        <Text dimColor> Rename</Text>
      </Box>
      <Box>
        <Text bold>Esc</Text>
        <Text dimColor> Close</Text>
      </Box>
    </Box>
  );
}

function WorkspaceShortcutBar() {
  return (
    <Box marginTop={1} borderStyle="single" borderColor="cyan" paddingX={1}>
      <Box marginRight={2}>
        <Text bold>Up/Down</Text>
        <Text dimColor> Action</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>Enter</Text>
        <Text dimColor> Run Action</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>C</Text>
        <Text dimColor> Manual Command</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>E</Text>
        <Text dimColor> Rename</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>R</Text>
        <Text dimColor> Snapshot</Text>
      </Box>
      <Box marginRight={2}>
        <Text bold>Esc</Text>
        <Text dimColor> Directory</Text>
      </Box>
      <Box>
        <Text bold>Q</Text>
        <Text dimColor> Quit</Text>
      </Box>
    </Box>
  );
}

function HelpPanel() {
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

function buildQuickActions(endpoint: Device | undefined): QuickAction[] {
  if (!endpoint) return [];

  const actions: QuickAction[] = [];
  const supports = new Set(endpoint.capabilities);

  if (supports.has('device.ping')) {
    actions.push({
      id: 'ping',
      label: 'Ping',
      description: 'Reachability check',
      command: 'device.ping',
      accent: 'cyan',
    });
  }

  if (supports.has('telemetry.getSnapshot')) {
    actions.push({
      id: 'snapshot',
      label: 'Snapshot',
      description: 'Refresh live status',
      command: 'telemetry.getSnapshot',
      accent: 'green',
    });
  }

  if (supports.has('led.toggle')) {
    actions.push({
      id: 'led-toggle',
      label: 'LED Toggle',
      description: 'Flip LED state',
      command: 'led.toggle',
      accent: 'yellow',
    });
  }

  if (supports.has('led.set')) {
    actions.push(
      {
        id: 'led-on',
        label: 'LED On',
        description: 'Drive LED high',
        command: 'led.set on',
        accent: 'green',
      },
      {
        id: 'led-off',
        label: 'LED Off',
        description: 'Drive LED low',
        command: 'led.set off',
        accent: 'magenta',
      },
    );
  }

  if (supports.has('esp32.lcd.print')) {
    actions.push({
      id: 'lcd-print',
      label: 'LCD Demo',
      description: 'Print default text',
      command: 'esp32.lcd.print Hello from Terminal',
      accent: 'cyan',
    });
  }

  if (supports.has('esp32.lcd.clear')) {
    actions.push({
      id: 'lcd-clear',
      label: 'LCD Clear',
      description: 'Clear the panel',
      command: 'esp32.lcd.clear',
      accent: 'yellow',
    });
  }

  return actions;
}

function runCommand(
  transport: ReturnType<typeof useWebSocketTransport>,
  device: Device,
  command: string,
) {
  transport.sendCommand(createEndpointCommandFromInput(device.id, command));
}
