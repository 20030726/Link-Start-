import {
  TELEMETRY_DISPLAY_FIELDS,
  buildEndpointActionDefinitions,
  createEndpointCommandFromInput,
  formatTelemetryValue,
  type Device,
  type DiscoveredEndpoint,
  type EndpointMetrics,
  type TelemetryDisplayField,
} from '@iot-terminal/core';
import { FormEvent, KeyboardEvent, PointerEvent, type CSSProperties, type ReactNode, useEffect, useMemo, useState } from 'react';
import { applyWebAliases, useGateway } from './useGateway.js';

type ActionState = 'idle' | 'sending' | 'success' | 'fail';

export function App() {
  const gateway = useGateway();
  const [endpointAliases, setEndpointAliases] = useState<Record<string, string>>(() =>
    readWebAliases(),
  );
  const devices = useMemo(
    () => applyWebAliases(gateway.endpoints, endpointAliases),
    [endpointAliases, gateway.endpoints],
  );
  const discoveredEndpoints = useMemo(
    () => applyWebAliases(gateway.discoveredEndpoints, endpointAliases),
    [endpointAliases, gateway.discoveredEndpoints],
  );
  const [selectedId, setSelectedId] = useState<string | undefined>();
  const [commandInput, setCommandInput] = useState('');
  const [commandHistory, setCommandHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number | null>(null);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(true);
  const [commandOpen, setCommandOpen] = useState(false);
  const [leftWidth, setLeftWidth] = useState(320);
  const [rightWidth, setRightWidth] = useState(360);
  const [actionStates, setActionStates] = useState<Record<string, ActionState>>({});
  const [clearedLogCount, setClearedLogCount] = useState(0);

  const selectedDevice =
    devices.find((device) => device.id === selectedId) ?? devices[0] ?? undefined;
  const selectedTelemetry = selectedDevice
    ? gateway.metricsByEndpointId[selectedDevice.id]
    : undefined;
  const detailFields = TELEMETRY_DISPLAY_FIELDS.filter((field) => field.priority === 'detail');
  const actions = buildEndpointActionDefinitions(selectedDevice);
  const activeSession = gateway.activeSession;
  const selectedIsConnected = Boolean(
    selectedDevice && activeSession?.endpointId === selectedDevice.id,
  );
  const onlineDeviceCount = devices.filter((device) => device.status === 'online').length;
  const visibleLogs = gateway.logs.slice(
    0,
    Math.max(0, gateway.logs.length - clearedLogCount),
  );
  const sendGatewayCommand = gateway.sendCommand;

  const renameDevice = (deviceId: string, name: string) => {
    const nextAliases = { ...endpointAliases, [deviceId]: name };
    setEndpointAliases(nextAliases);
    writeWebAliases(nextAliases);
  };

  const sendCommand = (command: string, actionId?: string) => {
    if (!selectedDevice) return false;
    if (actionId) setActionState(actionId, 'sending');

    const sent = gateway.sendCommand(createEndpointCommandFromInput(selectedDevice.id, command));
    if (actionId) setActionState(actionId, sent ? 'success' : 'fail');
    return sent;
  };

  const submitCommand = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const command = commandInput.trim() || 'device.ping';
    if (!selectedDevice) return;
    sendCommand(command);
    setCommandHistory((current) => [command, ...current.filter((item) => item !== command)].slice(0, 20));
    setHistoryIndex(null);
    setCommandInput('');
  };

  const handleCommandKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (commandHistory.length === 0) return;
      setHistoryIndex((current) => {
        const nextIndex = current === null ? 0 : Math.min(current + 1, commandHistory.length - 1);
        setCommandInput(commandHistory[nextIndex] ?? '');
        return nextIndex;
      });
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHistoryIndex((current) => {
        if (current === null) return null;
        const nextIndex = current - 1;
        setCommandInput(nextIndex < 0 ? '' : commandHistory[nextIndex] ?? '');
        return nextIndex < 0 ? null : nextIndex;
      });
    }
  };

  const setActionState = (actionId: string, state: ActionState) => {
    setActionStates((current) => ({ ...current, [actionId]: state }));
    if (state === 'success' || state === 'fail') {
      window.setTimeout(() => {
        setActionStates((current) => ({ ...current, [actionId]: 'idle' }));
      }, 1200);
    }
  };

  useEffect(() => {
    if (!gateway.connected || !selectedDevice) return;

    const refreshSnapshot = () => {
      sendGatewayCommand(
        createEndpointCommandFromInput(selectedDevice.id, 'telemetry.getSnapshot'),
        { silent: true },
      );
    };

    refreshSnapshot();
    const timer = window.setInterval(refreshSnapshot, 5000);
    return () => window.clearInterval(timer);
  }, [gateway.connected, selectedDevice?.id, sendGatewayCommand]);

  return (
    <div className="app-shell">
      <GlobalHeader
        connected={gateway.connected}
        selectedDevice={selectedDevice}
        activeSessionId={activeSession?.endpointId}
        onlineDeviceCount={onlineDeviceCount}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        onToggleLeft={() => setLeftOpen((open) => !open)}
        onToggleRight={() => setRightOpen((open) => !open)}
      />

      <div
        className={`workspace ${leftOpen ? 'left-open' : ''} ${rightOpen ? 'right-open' : ''}`}
        style={
          {
            '--left-panel-width': `${leftWidth}px`,
            '--right-panel-width': `${rightWidth}px`,
          } as CSSProperties
        }
      >
        <DeviceNavigator
          open={leftOpen}
          devices={devices}
          metricsByEndpointId={gateway.metricsByEndpointId}
          selectedId={selectedDevice?.id}
          onSelect={setSelectedId}
          onResize={(width) => setLeftWidth(width)}
        />

        <main className="control-stack" aria-live="polite">
          <DeviceOverview
            device={selectedDevice}
            metrics={selectedTelemetry}
            activeEndpointId={activeSession?.endpointId}
            connected={selectedIsConnected}
            onRename={renameDevice}
            onOpenCommand={() => setCommandOpen(true)}
          />

          <QuickActions
            actions={actions}
            actionStates={actionStates}
            disabled={!selectedDevice}
            onRun={(action) => sendCommand(action.command, action.id)}
          />

          <DetailedTelemetry metrics={selectedTelemetry} fields={detailFields} />

          <EventLog logs={visibleLogs} onClear={() => setClearedLogCount(gateway.logs.length)} compact />
        </main>

        <ConnectionPanel
          open={rightOpen}
          connected={gateway.connected}
          endpoints={discoveredEndpoints}
          devices={devices}
          activeEndpointId={activeSession?.endpointId}
          onScan={gateway.scanEndpoints}
          onRefresh={gateway.refreshDiscovery}
          onConnect={gateway.connectEndpoint}
          onDisconnect={gateway.disconnectEndpoint}
          onResize={(width) => setRightWidth(width)}
        />
      </div>
      {commandOpen ? (
        <CommandDialog onClose={() => setCommandOpen(false)}>
          <CommandConsole
            value={commandInput}
            disabled={!selectedDevice}
            recentResponse={visibleLogs[0]}
            onChange={setCommandInput}
            onSubmit={submitCommand}
            onKeyDown={handleCommandKeyDown}
          />
        </CommandDialog>
      ) : null}
    </div>
  );
}

function GlobalHeader({
  connected,
  selectedDevice,
  activeSessionId,
  onlineDeviceCount,
  leftOpen,
  rightOpen,
  onToggleLeft,
  onToggleRight,
}: {
  connected: boolean;
  selectedDevice: Device | undefined;
  activeSessionId: string | undefined;
  onlineDeviceCount: number;
  leftOpen: boolean;
  rightOpen: boolean;
  onToggleLeft: () => void;
  onToggleRight: () => void;
}) {
  return (
    <header className="global-header">
      <div className="brand-block">
        <p>Ink Terminal</p>
        <h1>Device Control / {selectedDevice?.name ?? 'No Device'}</h1>
      </div>
      <div className="system-summary">
        <StatusDot online={connected} />
        <span>{connected ? 'Gateway Connected' : 'Gateway Offline'}</span>
        <span>{activeSessionId ? '1 Active Session' : 'No Session'}</span>
        <span>{onlineDeviceCount} Device Online</span>
      </div>
      <div className="topbar-actions">
        <button type="button" className={leftOpen ? 'active' : ''} onClick={onToggleLeft}>
          Devices
        </button>
        <button type="button" className={rightOpen ? 'active' : ''} onClick={onToggleRight}>
          Connection
        </button>
      </div>
    </header>
  );
}

function DeviceNavigator({
  open,
  devices,
  metricsByEndpointId,
  selectedId,
  onSelect,
  onResize,
}: {
  open: boolean;
  devices: Device[];
  metricsByEndpointId: Record<string, EndpointMetrics>;
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onResize: (width: number) => void;
}) {
  const [query, setQuery] = useState('');
  const filteredDevices = devices.filter((device) =>
    `${device.name} ${device.location ?? ''} ${device.id}`.toLowerCase().includes(query.toLowerCase()),
  );

  return (
    <aside className={`side-panel left ${open ? 'open' : ''}`}>
      {open ? <ResizeHandle side="left" onResize={onResize} /> : null}
      <div className="side-heading">
        <span>Device Navigator</span>
        <strong>{devices.length}</strong>
      </div>
      <input
        className="navigator-search"
        value={query}
        placeholder="Search device"
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="side-list">
        {filteredDevices.length === 0 ? (
          <EmptyMessage title="No devices" body="Scan after the gateway is online." />
        ) : null}
        {filteredDevices.map((device) => (
          <DeviceCard
            key={device.id}
            device={device}
            metrics={metricsByEndpointId[device.id]}
            selected={selectedId === device.id}
            onSelect={() => onSelect(device.id)}
          />
        ))}
      </div>
    </aside>
  );
}

function DeviceCard({
  device,
  metrics,
  selected,
  onSelect,
}: {
  device: Device;
  metrics: EndpointMetrics | undefined;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      className={`device-nav ${selected ? 'selected' : ''} ${device.status === 'offline' ? 'dimmed' : ''}`}
      aria-current={selected ? 'page' : undefined}
      onClick={onSelect}
    >
      <div>
        <strong>{device.name}</strong>
        <span>{device.location ?? 'No IP'}</span>
        <span>{device.firmwareVersion}</span>
        <span>{metrics?.rssiDbm ? `RSSI ${metrics.rssiDbm} dBm` : 'Signal N/A'}</span>
        <span>Last seen {formatTimeAgo(device.lastSeenAt)}</span>
      </div>
      <span className={`pill ${device.status}`}>{device.status}</span>
    </button>
  );
}

function DeviceOverview({
  device,
  metrics,
  activeEndpointId,
  connected,
  onRename,
  onOpenCommand,
}: {
  device: Device | undefined;
  metrics: EndpointMetrics | undefined;
  activeEndpointId: string | undefined;
  connected: boolean;
  onRename: (deviceId: string, name: string) => void;
  onOpenCommand: () => void;
}) {
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const overview = buildOverviewMetrics(device, metrics);

  const startEditing = () => {
    if (!device) return;
    setNameInput(device.name);
    setEditingName(true);
  };

  const submitName = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!device) return;
    const nextName = nameInput.trim();
    if (nextName) onRename(device.id, nextName);
    setEditingName(false);
  };

  return (
    <section className={`page-card overview-card ${connected ? 'connected' : activeEndpointId ? 'other-active' : ''}`}>
      <div className="overview-header">
        <div>
          <p className="eyebrow">Device Overview</p>
          {editingName && device ? (
            <form className="device-name-form" onSubmit={submitName}>
              <input
                autoFocus
                value={nameInput}
                onBlur={() => setEditingName(false)}
                onChange={(event) => setNameInput(event.target.value)}
              />
            </form>
          ) : (
            <button
              type="button"
              className="device-title-button"
              disabled={!device}
              onClick={startEditing}
            >
              {device?.name ?? 'No device selected'}
            </button>
          )}
          <p className="muted">
            {device
              ? `${device.type} / ${device.firmwareVersion} / ${device.location ?? 'No IP'}`
              : 'Select a device from the left menu, or scan from the right panel.'}
          </p>
        </div>
        <div className="session-indicator">
          <span>Session</span>
          <strong>{connected ? 'Online' : activeEndpointId ? 'Linked elsewhere' : 'Idle'}</strong>
          {activeEndpointId && !connected ? <small>Active: {activeEndpointId}</small> : null}
          <button type="button" className="inline-command-button" onClick={onOpenCommand}>
            Command Console
          </button>
        </div>
      </div>
      <div className="overview-grid">
        {overview.map((item) => (
          <MetricCard key={item.label} label={item.label} value={item.value} tone={item.tone} />
        ))}
      </div>
    </section>
  );
}

function DetailedTelemetry({
  metrics,
  fields,
}: {
  metrics: EndpointMetrics | undefined;
  fields: TelemetryDisplayField[];
}) {
  return (
    <section className="page-card">
      <div className="card-header">
        <h3>Detailed Telemetry</h3>
        <span>{metrics?.timestamp ? new Date(metrics.timestamp).toLocaleTimeString() : 'No data'}</span>
      </div>
      <div className="detail-grid">
        {fields.map((field) => {
          const value = formatTelemetryValue(metrics, field);
          return (
            <div key={field.key} className={`detail-row ${value === 'N/A' ? 'empty-value' : ''}`}>
              <span>{field.label}</span>
              <strong>{value}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function MetricCard({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <article className={`metric-card ${tone ?? ''} ${value === 'N/A' ? 'empty-value' : ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

function QuickActions({
  actions,
  actionStates,
  disabled,
  onRun,
}: {
  actions: ReturnType<typeof buildEndpointActionDefinitions>;
  actionStates: Record<string, ActionState>;
  disabled: boolean;
  onRun: (action: ReturnType<typeof buildEndpointActionDefinitions>[number]) => void;
}) {
  const groups = groupActions(actions);

  return (
    <section className="page-card">
      <div className="card-header">
        <h3>Quick Actions</h3>
        <span>{actions.length}</span>
      </div>
      {actions.length === 0 ? (
        <EmptyMessage title="No actions" body="Select a device with published capabilities." />
      ) : null}
      {groups.map((group) => (
        <div key={group.title} className="action-group">
          <h4>{group.title}</h4>
          <div className="action-list">
            {group.actions.map((action) => {
              const state = actionStates[action.id] ?? 'idle';
              return (
                <button
                  key={action.id}
                  type="button"
                  className={`action-item ${state}`}
                  disabled={disabled || state === 'sending'}
                  onClick={() => onRun(action)}
                >
                  <ActionIcon id={action.id} />
                  <strong>{action.label}</strong>
                  <span>{action.description}</span>
                  <small>{state === 'sending' ? 'Sending' : actionButtonLabel(action.command)}</small>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

function ConnectionPanel({
  open,
  connected,
  endpoints,
  devices,
  activeEndpointId,
  onScan,
  onRefresh,
  onConnect,
  onDisconnect,
  onResize,
}: {
  open: boolean;
  connected: boolean;
  endpoints: DiscoveredEndpoint[];
  devices: Device[];
  activeEndpointId: string | undefined;
  onScan: () => void;
  onRefresh: () => void;
  onConnect: (id: string) => void;
  onDisconnect: (id: string) => void;
  onResize: (width: number) => void;
}) {
  const activeDevice = devices.find((device) => device.id === activeEndpointId);

  return (
    <aside className={`side-panel right ${open ? 'open' : ''}`}>
      {open ? <ResizeHandle side="right" onResize={onResize} /> : null}
      <div className="side-heading">
        <span>Connection</span>
        <StatusDot online={connected} />
      </div>
      <section className="session-card">
        <span>Gateway</span>
        <strong>{connected ? 'Connected' : 'Offline'}</strong>
        <div className="panel-actions two">
          <button type="button" onClick={onScan}>Scan</button>
          <button type="button" onClick={onRefresh}>Refresh</button>
        </div>
      </section>
      <section className={`session-card ${activeEndpointId ? 'active' : ''}`}>
        <span>Active Session</span>
        <strong>{activeEndpointId ?? 'None'}</strong>
        {activeDevice ? <small>Bound Device: {activeDevice.name}</small> : null}
        {activeEndpointId ? <button type="button" onClick={() => onDisconnect(activeEndpointId)}>Disconnect</button> : null}
      </section>
      <div className="side-heading">
        <span>Available Devices</span>
        <strong>{endpoints.length}</strong>
      </div>
      <div className="side-list">
        {endpoints.length === 0 ? (
          <EmptyMessage
            title={connected ? 'No discovered endpoints' : 'Gateway offline'}
            body={connected ? 'Scan for network endpoints.' : 'Start the gateway first.'}
          />
        ) : null}
        {endpoints.map((endpoint) => (
          <article key={endpoint.id} className="discovery-item">
            <div>
              <strong>{endpoint.name}</strong>
              <span>{endpoint.address}</span>
            </div>
            <button type="button" onClick={() => onConnect(endpoint.id)}>
              {activeEndpointId === endpoint.id ? 'Reconnect' : 'Connect'}
            </button>
          </article>
        ))}
      </div>
    </aside>
  );
}

function ResizeHandle({ side, onResize }: { side: 'left' | 'right'; onResize: (width: number) => void }) {
  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    const startX = event.clientX;
    const panel = event.currentTarget.closest('.side-panel');
    const startWidth = panel?.getBoundingClientRect().width ?? (side === 'left' ? 320 : 360);

    const handlePointerMove = (moveEvent: globalThis.PointerEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextWidth = side === 'left' ? startWidth + delta : startWidth - delta;
      onResize(Math.min(520, Math.max(240, Math.round(nextWidth))));
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  return (
    <button
      type="button"
      className={`resize-handle ${side}`}
      aria-label={`Resize ${side} panel`}
      onPointerDown={handlePointerDown}
    />
  );
}

function EventLog({ logs, onClear, compact = false }: { logs: string[]; onClear: () => void; compact?: boolean }) {
  return (
    <section className={`page-card log-card ${compact ? 'compact' : ''}`}>
      <div className="card-header">
        <h3>Event Log</h3>
        <button type="button" onClick={onClear}>Clear</button>
      </div>
      <div className="log-stream" role="log" aria-live="polite">
        {logs.length === 0 ? <EmptyMessage title="No logs yet" body="Gateway and command events appear here." /> : null}
        {[...logs].reverse().map((log) => (
          <div key={log} className={`log-line ${logLevel(log).toLowerCase()}`}>
            <span>{logTime(log)}</span>
            <strong>{logLevel(log)}</strong>
            <p>{logMessage(log)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function CommandDialog({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={onClose}>
      <div className="command-dialog" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
        <div className="dialog-header">
          <span>Engineering Console</span>
          <button type="button" onClick={onClose}>Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function CommandConsole({
  value,
  disabled,
  recentResponse,
  onChange,
  onSubmit,
  onKeyDown,
}: {
  value: string;
  disabled: boolean;
  recentResponse: string | undefined;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <section className="page-card command-card">
      <div className="card-header">
        <h3>Command Console</h3>
        <span>Enter to send · Up/Down history</span>
      </div>
      <form className="command-form" onSubmit={onSubmit}>
        <span className="prompt">&gt;</span>
        <input
          value={value}
          disabled={disabled}
          placeholder={disabled ? 'Select a device first' : 'device.ping'}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
        />
        <button type="submit" disabled={disabled}>Send</button>
      </form>
      <div className="command-response">
        {recentResponse ? `[${logLevel(recentResponse)}] ${logMessage(recentResponse)}` : '[INFO] Waiting for command output'}
      </div>
    </section>
  );
}

function ActionIcon({ id }: { id: string }) {
  if (id.includes('snapshot')) return <IconFrame path="M5 8h3l2-2h4l2 2h3v10H5V8Zm7 8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" />;
  if (id.includes('led')) return <IconFrame path="M12 3a5 5 0 0 0-3 9v3h6v-3a5 5 0 0 0-3-9Zm-3 15h6m-5 3h4" />;
  if (id.includes('lcd')) return <IconFrame path="M4 6h16v10H4V6Zm4 14h8m-4-4v4" />;
  if (id.includes('ping')) return <IconFrame path="M12 19v2m0-18v2m7 7h2M3 12h2m11.95 4.95 1.42 1.42M5.63 5.63l1.42 1.42m9.9-1.42-1.42 1.42M5.63 18.37l1.42-1.42M8 12a4 4 0 1 1 8 0 4 4 0 0 1-8 0Z" />;
  return <IconFrame path="M6 12h12M12 6v12" />;
}

function IconFrame({ path }: { path: string }) {
  return (
    <span className="action-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d={path} />
      </svg>
    </span>
  );
}

function EmptyMessage({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-message">
      <strong>{title}</strong>
      <span>{body}</span>
    </div>
  );
}

function StatusDot({ online }: { online: boolean }) {
  return <span className={`status-dot ${online ? 'online' : 'offline'}`} />;
}

function buildOverviewMetrics(device: Device | undefined, metrics: EndpointMetrics | undefined) {
  const health = metrics?.health ?? 'N/A';
  const status = metrics?.errorCode ? 'Error' : metrics?.warning ? 'Warning' : device?.status === 'online' ? 'Normal' : 'N/A';

  return [
    { label: 'Health', value: formatRawValue(health), tone: health === 'nominal' ? 'ok' : undefined },
    { label: 'Latency', value: formatNumber(metrics?.latencyMs, 'ms') },
    { label: 'Uptime', value: formatNumber(metrics?.uptimeSec, 's') },
    { label: 'Signal', value: formatNumber(metrics?.rssiDbm, 'dBm') },
    { label: 'LED State', value: metrics?.ledOn === undefined ? 'N/A' : metrics.ledOn ? 'ON' : 'OFF' },
    { label: 'Status', value: status, tone: status === 'Error' ? 'error' : status === 'Warning' ? 'warn' : undefined },
  ];
}

function groupActions(actions: ReturnType<typeof buildEndpointActionDefinitions>) {
  return [
    {
      title: 'Diagnostics',
      actions: actions.filter((action) => action.command.includes('ping') || action.command.includes('Snapshot')),
    },
    {
      title: 'Control',
      actions: actions.filter((action) => action.command.includes('led') || action.command.includes('reboot')),
    },
    {
      title: 'Tools',
      actions: actions.filter((action) => action.command.includes('lcd') || action.command.includes('serial')),
    },
  ].filter((group) => group.actions.length > 0);
}

function actionButtonLabel(command: string) {
  if (command.includes('toggle')) return 'Toggle';
  if (command.includes('set on')) return 'Turn On';
  if (command.includes('set off')) return 'Turn Off';
  if (command.includes('snapshot')) return 'Request';
  if (command.includes('ping')) return 'Ping';
  if (command.includes('reboot')) return 'Restart';
  return 'Execute';
}

function logTime(log: string) {
  return log.split(' ')[0] ?? '--:--:--';
}

function logMessage(log: string) {
  const message = log.replace(/^\S+\s*/, '');
  if (message.includes('mock-server unavailable')) return 'Gateway unavailable';
  if (message.includes('mock-server connection closed')) return 'Gateway connection closed';
  if (message.includes('connected to mock-server')) return 'Gateway connected';
  if (message.includes('endpoint registry updated')) return message.replace(/:.*$/, '');
  if (message.includes('network scan complete')) return message;
  return message.replace(/ws:\/\/\S+/g, 'gateway').replace(/[a-z0-9-]{18,}/gi, (value) => `${value.slice(0, 10)}...`);
}

function logLevel(log: string) {
  const lower = log.toLowerCase();
  if (lower.includes('error') || lower.includes('failed') || lower.includes('cannot')) return 'ERROR';
  if (lower.includes('warn') || lower.includes('closed') || lower.includes('offline')) return 'WARN';
  if (lower.includes('result') || lower.includes('connected to') || lower.includes('updated')) return 'OK';
  return 'INFO';
}

function formatNumber(value: number | undefined, unit: string) {
  return typeof value === 'number' ? `${Math.round(value)} ${unit}` : 'N/A';
}

function formatRawValue(value: string | undefined) {
  return value && value !== '' ? value : 'N/A';
}

function formatTimeAgo(value: string) {
  const timestamp = Date.parse(value);
  if (Number.isNaN(timestamp)) return 'unknown';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 5) return 'now';
  if (seconds < 60) return `${seconds}s ago`;
  return `${Math.floor(seconds / 60)}m ago`;
}

const WEB_ALIAS_STORAGE_KEY = 'iot-terminal:web:endpoint-aliases';

function readWebAliases() {
  if (typeof window === 'undefined') return {};

  try {
    return JSON.parse(window.localStorage.getItem(WEB_ALIAS_STORAGE_KEY) ?? '{}') as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
}

function writeWebAliases(aliases: Record<string, string>) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(WEB_ALIAS_STORAGE_KEY, JSON.stringify(aliases));
}
