# App Surface

This block is reserved for the future desktop app shell.

## Role

- Wrap shared core logic inside a desktop runtime.
- Reuse the same gateway and endpoint contracts as Terminal and Web.
- Own native packaging, filesystem integration, and desktop settings.

## Current State

- The desktop runtime is not implemented yet.
- Tauri is the preferred target.
- Electron remains an optional fallback if Tauri becomes a blocker.

## What Belongs Here

- Desktop shell bootstrap.
- Native menu, window, and tray integration.
- Desktop-only persistence and config UX.

## What Does Not Belong Here

- Shared protocol contracts.
- Shared command parsing.
- Mock server transport behavior.
- Terminal-specific Ink UI.
