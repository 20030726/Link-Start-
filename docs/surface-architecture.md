# Surface Architecture

## Product Surfaces

The repository is now organized around three client surfaces plus one supporting gateway.

### 1. Terminal

Path: `apps/terminal`

Role:

- Ink-based operator UI.
- Best for local developer workflows and keyboard-first control.
- Talks to the gateway over WebSocket.

### 2. App

Path: `apps/app`

Role:

- Future desktop shell.
- Will reuse shared core logic and gateway contracts.
- Will own desktop-only runtime concerns such as packaging, window management, and filesystem integration.

### 3. Web

Path: `apps/web`

Role:

- Browser-based client.
- Reuses shared core contracts.
- Best fit for Docker-based local stacks because it runs cleanly in a browser.

## Shared Layer

Path: `packages/core`

Role:

- Protocol contracts.
- Endpoint types.
- Telemetry formatting helpers.
- Shared command parsing and action definitions.

## Gateway Layer

Path: `apps/mock-server`

Role:

- Local WebSocket gateway.
- Discovery.
- Mock endpoint registry.
- Optional serial bridge.

## Docker Placement

Docker is currently for the gateway and browser-oriented workflows:

- `apps/mock-server`
- `apps/web`
- workspace checks like typecheck, lint, and test

Docker is not the main runtime for these surfaces right now:

- `apps/terminal`: better run locally because Ink is TTY-first
- `apps/app`: future desktop shell should run natively, not primarily inside Docker
