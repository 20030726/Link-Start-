# Workspace Templates

## Decision

The terminal MVP uses workspace templates defined in code.

User-customizable workspace creation is intentionally deferred to future Tauri, Electron, or Web versions, where richer UI controls and persistence are easier to provide.

## Current Flow

```txt
Endpoint Directory
  -> Enter selected endpoint
Endpoint Workspace
  -> Esc back to directory
```

## Template Strategy

The terminal chooses a workspace from the endpoint kind:

- `esp32` uses the ESP32 workspace template.
- `robot`, `server`, `satellite`, and unknown endpoint kinds use the generic endpoint workspace for now.

## Future Direction

Later app versions can add:

- User-editable workspace layouts.
- Saved endpoint profiles.
- Manifest-driven workspace generation.
- Custom command panels.
- Web/Tauri/Electron profile editors.
