import { useCallback, useEffect, useRef, useState } from 'react';
import WebSocket from 'ws';
import {
  createProtocolMessage,
  type ConnectionSession,
  type Device,
  type DiscoveredEndpoint,
  type EndpointCommand,
  type EndpointCommandResult,
  type EndpointMetrics,
  type ProtocolMessage,
  type ProtocolErrorPayload,
  type TerminalLogEntry,
} from '@iot-terminal/core';

interface WebSocketTransportState {
  connected: boolean;
  endpoints: Device[];
  discoveredEndpoints: DiscoveredEndpoint[];
  activeSession?: ConnectionSession;
  metricsByEndpointId: Record<string, EndpointMetrics>;
  logs: TerminalLogEntry[];
}

const INITIAL_TRANSPORT_STATE: Omit<WebSocketTransportState, 'logs'> = {
  connected: false,
  endpoints: [],
  discoveredEndpoints: [],
  activeSession: undefined,
  metricsByEndpointId: {},
};

export function useWebSocketTransport(url = 'ws://localhost:8787') {
  const socketRef = useRef<WebSocket | null>(null);
  const [state, setState] = useState<WebSocketTransportState>({
    ...INITIAL_TRANSPORT_STATE,
    logs: [],
  });

  const appendLog = useCallback((message: string, level: TerminalLogEntry['level'] = 'info') => {
    setState((current) => ({
      ...current,
      logs: [createLog(message, level), ...current.logs].slice(0, 50),
    }));
  }, []);

  useEffect(() => {
    let disposed = false;
    let retryTimer: NodeJS.Timeout | undefined;

    const scheduleReconnect = () => {
      if (disposed || retryTimer) return;
      retryTimer = setTimeout(() => {
        retryTimer = undefined;
        connect();
      }, 1000);
    };

    const connect = () => {
      if (disposed) return;

      const socket = new WebSocket(url);
      socketRef.current = socket;

      socket.on('open', () => {
        setState((current) => ({ ...current, connected: true }));
        appendLog(`connected to mock-server ${url}`);
        socket.send(JSON.stringify(createProtocolMessage('endpoint.list', {})));
        socket.send(JSON.stringify(createProtocolMessage('endpoint.scan.result', {})));
      });

      socket.on('close', () => {
        setState((current) => ({ ...current, ...INITIAL_TRANSPORT_STATE }));
        appendLog('mock-server connection closed', 'warn');
        scheduleReconnect();
      });

      socket.on('error', () => {
        setState((current) => ({ ...current, ...INITIAL_TRANSPORT_STATE }));
        appendLog(`mock-server unavailable at ${url}`, 'warn');
        scheduleReconnect();
      });

      socket.on('message', (data) => {
        const message = parseMessage(data.toString());
        if (!message) return;

        if (message.type === 'server.hello') {
          appendLog('mock-server hello received');
        }

        if (message.type === 'error') {
          const payload = message.payload as ProtocolErrorPayload;
          const code = payload.code ? ` [${payload.code}]` : '';
          const detail = payload.message ?? 'Unknown protocol error';
          appendLog(`server error${code}: ${detail}`, 'error');
        }

        if (message.type === 'endpoint.list') {
          const endpoints = (message.payload as { endpoints?: Device[] }).endpoints ?? [];
          setState((current) => ({ ...current, endpoints }));
          appendLog(`endpoint registry updated: ${endpoints.length} loaded`);
        }

        if (message.type === 'endpoint.scan.result') {
          const endpoints =
            (message.payload as { endpoints?: DiscoveredEndpoint[] }).endpoints ?? [];
          setState((current) => ({ ...current, discoveredEndpoints: endpoints }));
          appendLog(`network scan complete: ${endpoints.length} endpoints discovered`);
        }

        if (message.type === 'endpoint.metrics') {
          const payload = message.payload as { endpointId?: string; metrics?: EndpointMetrics };
          if (!payload.endpointId || !payload.metrics) return;
          setState((current) => ({
            ...current,
            metricsByEndpointId: {
              ...current.metricsByEndpointId,
              [payload.endpointId!]: payload.metrics!,
            },
          }));
        }

        if (message.type === 'command.result') {
          const payload = message.payload as {
            result?: EndpointCommandResult;
            metrics?: EndpointMetrics;
          };
          const result = payload.result;
          if (result) appendLog(`server command result: ${result.message}`);
          if (result && payload.metrics) {
            setState((current) => ({
              ...current,
              metricsByEndpointId: {
                ...current.metricsByEndpointId,
                [result.endpointId]: payload.metrics!,
              },
            }));
          }
        }

        if (message.type === 'connection.open') {
          const payload = message.payload as { session?: ConnectionSession; endpointId?: string };
          if (payload.session) {
            setState((current) => ({ ...current, activeSession: payload.session }));
            appendLog(`connected to ${payload.endpointId ?? payload.session.endpointId}`);
          }
        }

        if (message.type === 'connection.closed') {
          const payload = message.payload as { session?: ConnectionSession; endpointId?: string };
          setState((current) => ({
            ...current,
            activeSession: payload.session?.state === 'connected' ? payload.session : undefined,
          }));
          appendLog(`disconnected from ${payload.endpointId ?? 'endpoint'}`, 'warn');
        }
      });
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      socketRef.current?.close();
    };
  }, [appendLog, url]);

  const sendCommand = useCallback(
    (command: EndpointCommand) => {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        appendLog(`cannot send ${command.name}: websocket is not connected`, 'warn');
        return false;
      }

      appendLog(`sending ${command.name} to ${command.endpointId}`);
      socket.send(JSON.stringify(createProtocolMessage('command.send', { command })));
      return true;
    },
    [appendLog],
  );

  const scanEndpoints = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      appendLog('cannot scan: websocket is not connected', 'warn');
      return false;
    }

    appendLog('starting network scan');
    socket.send(JSON.stringify(createProtocolMessage('endpoint.scan.result', {})));
    return true;
  }, [appendLog]);

  const connectEndpoint = useCallback(
    (endpointId: string) => {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        appendLog(`cannot connect ${endpointId}: websocket is not connected`, 'warn');
        return false;
      }

      appendLog(`opening connection to ${endpointId}`);
      socket.send(JSON.stringify(createProtocolMessage('connection.open', { endpointId })));
      return true;
    },
    [appendLog],
  );

  const disconnectEndpoint = useCallback(
    (endpointId: string) => {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        appendLog(`cannot disconnect ${endpointId}: websocket is not connected`, 'warn');
        return false;
      }

      appendLog(`closing connection to ${endpointId}`);
      socket.send(JSON.stringify(createProtocolMessage('connection.closed', { endpointId })));
      return true;
    },
    [appendLog],
  );

  return {
    ...state,
    sendCommand,
    scanEndpoints,
    connectEndpoint,
    disconnectEndpoint,
    logEvent: appendLog,
  };
}

function parseMessage(raw: string): ProtocolMessage | undefined {
  try {
    return JSON.parse(raw) as ProtocolMessage;
  } catch {
    return undefined;
  }
}

function createLog(message: string, level: TerminalLogEntry['level'] = 'info'): TerminalLogEntry {
  return {
    id: `ws-${Date.now()}-${Math.random()}`,
    timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
    level,
    message,
  };
}
