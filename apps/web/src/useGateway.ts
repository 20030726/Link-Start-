import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyAliases,
  createProtocolMessage,
  type ConnectionSession,
  type Device,
  type DiscoveredEndpoint,
  type EndpointCommand,
  type EndpointCommandResult,
  type EndpointMetrics,
  type ProtocolErrorPayload,
  type ProtocolMessage,
} from '@iot-terminal/core';

interface GatewayState {
  connected: boolean;
  endpoints: Device[];
  discoveredEndpoints: DiscoveredEndpoint[];
  metricsByEndpointId: Record<string, EndpointMetrics>;
  activeSession?: ConnectionSession;
  logs: string[];
}

const INITIAL_GATEWAY_STATE: Omit<GatewayState, 'logs'> = {
  connected: false,
  endpoints: [],
  discoveredEndpoints: [],
  metricsByEndpointId: {},
  activeSession: undefined,
};

export function useGateway(url = resolveGatewayUrl()) {
  const socketRef = useRef<WebSocket | null>(null);
  const [state, setState] = useState<GatewayState>({
    ...INITIAL_GATEWAY_STATE,
    logs: [],
  });

  const appendLog = useCallback((message: string) => {
    setState((current) => ({
      ...current,
      logs: [`${new Date().toLocaleTimeString()} ${message}`, ...current.logs].slice(0, 50),
    }));
  }, []);

  useEffect(() => {
    let disposed = false;
    let retryTimer: number | undefined;

    const scheduleReconnect = () => {
      if (disposed || retryTimer) return;
      retryTimer = window.setTimeout(() => {
        retryTimer = undefined;
        connect();
      }, 1000);
    };

    const connect = () => {
      if (disposed) return;

      const socket = new WebSocket(url);
      socketRef.current = socket;

      socket.addEventListener('open', () => {
        setState((current) => ({ ...current, connected: true }));
        appendLog(`connected to mock-server ${url}`);
        socket.send(JSON.stringify(createProtocolMessage('endpoint.list', {})));
        socket.send(JSON.stringify(createProtocolMessage('endpoint.scan.result', {})));
      });

      socket.addEventListener('close', () => {
        setState((current) => ({ ...current, ...INITIAL_GATEWAY_STATE }));
        appendLog('mock-server connection closed');
        scheduleReconnect();
      });

      socket.addEventListener('error', () => {
        setState((current) => ({ ...current, ...INITIAL_GATEWAY_STATE }));
        appendLog(`mock-server unavailable at ${url}`);
        scheduleReconnect();
      });

      socket.addEventListener('message', (event) => {
        const message = parseMessage(String(event.data));
        if (!message) return;

        if (message.type === 'server.hello') {
          appendLog('mock-server hello received');
          return;
        }

        if (message.type === 'error') {
          const payload = message.payload as ProtocolErrorPayload;
          const code = payload.code ? ` [${payload.code}]` : '';
          appendLog(`server error${code}: ${payload.message ?? 'Unknown protocol error'}`);
          return;
        }

        if (message.type === 'endpoint.list') {
          const endpoints = (message.payload as { endpoints?: Device[] }).endpoints ?? [];
          setState((current) => ({ ...current, endpoints }));
          appendLog(`endpoint registry updated: ${endpoints.length} loaded`);
          return;
        }

        if (message.type === 'endpoint.scan.result') {
          const endpoints =
            (message.payload as { endpoints?: DiscoveredEndpoint[] }).endpoints ?? [];
          setState((current) => ({ ...current, discoveredEndpoints: endpoints }));
          appendLog(`network scan complete: ${endpoints.length} endpoints discovered`);
          return;
        }

        if (message.type === 'endpoint.metrics') {
          const payload = message.payload as { endpointId?: string; metrics?: EndpointMetrics };
          const endpointId = payload.endpointId;
          const metrics = payload.metrics;
          if (!endpointId || !metrics) return;
          setState((current) => ({
            ...current,
            metricsByEndpointId: {
              ...current.metricsByEndpointId,
              [endpointId]: metrics,
            },
          }));
          return;
        }

        if (message.type === 'command.result') {
          const payload = message.payload as {
            result?: EndpointCommandResult;
            metrics?: EndpointMetrics;
          };
          const result = payload.result;
          if (result) appendLog(`server command result: ${result.message}`);
          if (result && payload.metrics) {
            const metrics = payload.metrics;
            setState((current) => ({
              ...current,
              metricsByEndpointId: {
                ...current.metricsByEndpointId,
                [result.endpointId]: metrics,
              },
            }));
          }
          return;
        }

        if (message.type === 'connection.open') {
          const payload = message.payload as { session?: ConnectionSession; endpointId?: string };
          if (payload.session) {
            setState((current) => ({ ...current, activeSession: payload.session }));
            appendLog(`connected to ${payload.endpointId ?? payload.session.endpointId}`);
          }
          return;
        }

        if (message.type === 'connection.closed') {
          const payload = message.payload as { session?: ConnectionSession; endpointId?: string };
          setState((current) => ({
            ...current,
            activeSession: payload.session?.state === 'connected' ? payload.session : undefined,
          }));
          appendLog(`disconnected from ${payload.endpointId ?? 'endpoint'}`);
        }
      });
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      socketRef.current?.close();
    };
  }, [appendLog, url]);

  const sendCommand = useCallback(
    (command: EndpointCommand, options?: { silent?: boolean }) => {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) {
        if (!options?.silent) appendLog(`cannot send ${command.name}: websocket is not connected`);
        return false;
      }

      if (!options?.silent) appendLog(`sending ${command.name} to ${command.endpointId}`);
      socket.send(JSON.stringify(createProtocolMessage('command.send', { command })));
      return true;
    },
    [appendLog],
  );

  const scanEndpoints = useCallback(() => {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      appendLog('cannot scan: websocket is not connected');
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
        appendLog(`cannot connect ${endpointId}: websocket is not connected`);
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
        appendLog(`cannot disconnect ${endpointId}: websocket is not connected`);
        return false;
      }

      appendLog(`closing connection to ${endpointId}`);
      socket.send(JSON.stringify(createProtocolMessage('connection.closed', { endpointId })));
      return true;
    },
    [appendLog],
  );

  return useMemo(
    () => ({
      ...state,
      sendCommand,
      scanEndpoints,
      refreshDiscovery: scanEndpoints,
      connectEndpoint,
      disconnectEndpoint,
      logEvent: appendLog,
    }),
    [appendLog, connectEndpoint, disconnectEndpoint, scanEndpoints, sendCommand, state],
  );
}

export function applyWebAliases<T extends { id: string; name: string }>(
  items: readonly T[],
  aliases: Record<string, string>,
) {
  return applyAliases(items, aliases);
}

function parseMessage(raw: string): ProtocolMessage | undefined {
  try {
    return JSON.parse(raw) as ProtocolMessage;
  } catch {
    return undefined;
  }
}

function resolveGatewayUrl() {
  if (typeof window === 'undefined') return 'ws://localhost:8787';

  const params = new URLSearchParams(window.location.search);
  return params.get('ws') ?? 'ws://localhost:8787';
}
