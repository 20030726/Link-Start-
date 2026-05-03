# Communication Terminal

Internal MVP for a TypeScript + Ink communication terminal. The app is a generic entry point for discovering, connecting to, monitoring, and sending commands to different endpoint types such as ESP32 nodes, robots, servers, and satellites.

## Requirements

- Node.js 24+
- Corepack
- pnpm 10.10.0 via Corepack
- Docker, optional for later mock/dev/test workflows

## Setup

```bash
corepack enable pnpm
pnpm install
```

## Development

Run the terminal MVP:

```bash
pnpm dev
```

Run only the WebSocket mock server:

```bash
pnpm mock-server
```

Run the WebSocket mock server and terminal in two shells:

```bash
pnpm mock-server
pnpm dev
```

The terminal connects to `ws://localhost:8787`. If the mock server is unavailable, the terminal shows connection warnings and keeps retrying until the server comes back.

Bridge a real ESP32 over serial into the WebSocket server:

```bash
SERIAL_PORT=/dev/cu.usbserial-0001 pnpm mock-server
pnpm dev
```

With `SERIAL_PORT` set, the mock server keeps the mock endpoints and also exposes one real serial-backed endpoint to the terminal over WebSocket.

## Verification

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm format:check
```

## Current Scope

- Terminal UI is driven by the WebSocket server state.
- Hero status fields are Health, Latency, Uptime, and Packet Loss.
- Command input is a lightweight mock entry point, not a full shell.
- `N Connect` opens endpoint discovery.
- `S Scan` inside the connection view asks the server to refresh discovery results.
- `Enter` connects to the selected discovered endpoint.
- `D Disconnect` closes the active external connection state.
- Connecting a scanned endpoint updates the endpoint list status to `ONLINE`.
- Disconnecting updates the active connected endpoint status to `OFFLINE`.
- `Enter` from the endpoint directory opens the selected endpoint workspace.
- `Esc` from a workspace returns to the endpoint directory.
- Workspace templates are fixed in code for the terminal MVP.
- User-customizable workspaces are deferred to future Tauri, Electron, or Web apps.
- ESP32 framework API contracts are documented in `docs/esp32-framework-api.md`.
- ESP board profiles and LED/LCD mock APIs are documented in `docs/esp-board-support.md`.
- `apps/mock-server` provides the current WebSocket gateway for endpoint list, discovery, connect, disconnect, and metrics updates.
- `apps/mock-server` can also bridge one real ESP32 serial device into the same WebSocket endpoint list.
- Real endpoint transports, Tauri, Electron, and Web UI are future phases.

## Project Structure

```txt
apps/
  terminal/      Ink terminal MVP
  mock-server/   WebSocket gateway, discovery service, and serial bridge

firmware/        PlatformIO firmware projects for supported ESP-family boards

packages/
  core/          Shared endpoint types, commands, shortcuts, status display metadata

agents/          Agent role documents
docs/            Agent interaction guide
```

## Docker

Docker uses one reusable workspace image for checks and one runtime service for the mock server. To build images, Docker Desktop or the Docker daemon must be running:

```bash
docker compose build
```

Common Docker flows:

```bash
pnpm docker:typecheck
pnpm docker:lint
pnpm docker:test
pnpm docker:mock-server
```
