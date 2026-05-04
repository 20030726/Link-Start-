import React, { useEffect, useMemo, useState } from 'react';
import { Box, useApp, useInput, useStdout } from 'ink';
import {
  TELEMETRY_DISPLAY_FIELDS,
  createEndpointCommandFromInput,
  sanitizeCommandInput,
  type Device,
} from '@iot-terminal/core';
import {
  CommandInput,
  ConnectionPanel,
  ConnectionShortcutBar,
  ConnectionView,
  DirectoryShortcutBar,
  DirectoryView,
  EndpointWorkspace,
  Header,
  HelpPanel,
  RecentLog,
  RenameInput,
  WorkspaceShortcutBar,
} from './components.js';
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

function runCommand(
  transport: ReturnType<typeof useWebSocketTransport>,
  device: Device,
  command: string,
) {
  transport.sendCommand(createEndpointCommandFromInput(device.id, command));
}
