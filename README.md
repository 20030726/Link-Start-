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

## Surfaces

- `apps/terminal`: Ink terminal client for keyboard-first local operation.
- `apps/app`: future desktop shell for Tauri or Electron.
- `apps/web`: browser client for gateway-backed workflows.
- `apps/mock-server`: local gateway, discovery service, mock endpoint registry, and optional serial bridge.

See `docs/surface-architecture.md` for the surface split and Docker placement.

## Development

Run the terminal MVP:

```bash
pnpm dev
```

Run the web client with the mock server in two local processes:

```bash
pnpm web
```

Open the Web UI after Vite starts:

```txt
http://localhost:5173
```

If another device on the same Wi-Fi needs to open the Web UI, use this machine's LAN IP:

```txt
http://<computer-lan-ip>:5173
```

The Web UI connects to the gateway over WebSocket. You can override the gateway address with the `ws` query parameter:

```txt
http://localhost:5173?ws=ws://192.168.31.217:8787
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
pnpm dev:web
```

With `SERIAL_PORT` set, the mock server exposes one real serial-backed endpoint to the terminal and Web clients over WebSocket.

On macOS, list serial devices with:

```bash
ls /dev/cu.*
```

Typical serial startup flow for the Web UI:

```bash
SERIAL_PORT=/dev/cu.usbserial-0001 pnpm web
```

Then open:

```txt
http://localhost:5173?ws=ws://localhost:8787
```

If the browser runs on another machine, replace `localhost` with the computer running `pnpm mock-server`:

```txt
http://<web-host-ip>:5173?ws=ws://<gateway-host-ip>:8787
```

For network-discovered ESP endpoints, the board firmware must expose the HTTP info endpoint used by the gateway:

```txt
http://<board-ip>/iot-terminal/info
```

When the gateway is online, use `Scan` in the Web UI. Discovered endpoints appear in the right Discovery menu; click `Connect` to open a session and show the device page.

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
- Web UI is available in `apps/web` and uses the same gateway protocol as the terminal app.
- Real endpoint transports beyond the current serial bridge and network probe remain future phases.

## Project Structure

```txt
apps/
  terminal/      Ink terminal MVP
  app/           Future desktop shell
  web/           Browser client
  mock-server/   WebSocket gateway, discovery service, and serial bridge

firmware/        PlatformIO firmware projects for supported ESP-family boards

packages/
  core/          Shared endpoint types, commands, shortcuts, status display metadata

agents/          Agent role documents
docs/            Agent interaction guide
```

## Docker

Docker is currently meant for the gateway and browser stack, not for the terminal UI or the future desktop shell.

- Good Docker targets: `apps/mock-server`, `apps/web`, typecheck, lint, test
- Not primary Docker targets: `apps/terminal`, `apps/app`

To build images, Docker Desktop or the Docker daemon must be running:

```bash
docker compose build
```

Common Docker flows:

```bash
pnpm docker:typecheck
pnpm docker:lint
pnpm docker:test
pnpm docker:mock-server
pnpm docker:dev
```

`pnpm docker:dev` starts both the WebSocket gateway and the browser client. Open `http://localhost:5173` after the stack is ready.
