# ESP32 Framework API Readiness

## Recommendation

Build the ESP32 framework API before starting Tauri, Electron, or Web.

Reason: desktop and web apps should reuse the same endpoint discovery, connection, command, metrics, and workspace contracts. Building the ESP32 API first stabilizes the core communication layer.

## Current Interface Status

Ready as core contracts:

- `DiscoveredEndpoint`
- `ConnectionSession`
- `EndpointCommand`
- `EndpointCommandResult`
- `EndpointDiscoveryProvider`
- `EndpointTransportClient`
- `EndpointWorkspaceDefinition`
- `ESP32_WORKSPACE_DEFINITION`
- `GENERIC_WORKSPACE_DEFINITION`
- `ESP_BOARD_PROFILES`
- LED commands: `led.toggle`, `led.set`
- LCD commands: `esp32.lcd.print`, `esp32.lcd.clear`

Implemented as mock terminal behavior:

- Endpoint discovery
- Connect selected endpoint
- Disconnect active session
- Send mock command
- Refresh endpoint metrics
- Open fixed-code endpoint workspace
- ESP32-specific workspace template
- LED state updates
- LCD text and clear updates for the ESP32-S3 LCD board

Implemented as mock-server WebSocket behavior:

- `server.hello`
- `endpoint.list`
- `endpoint.metrics`
- `connection.open`
- `connection.closed`
- `command.send`
- `command.result`
- LED state updates over WebSocket commands
- LCD text/clear updates over WebSocket commands
- Optional serial bridge for one real ESP32 exposed through the same WebSocket protocol

Partially implemented now:

- Real ESP32 command serialization through a local serial-to-WebSocket bridge
- Real ESP32 command response parsing for `READY`, `OK`, `ERR`, and `STATUS` lines

Not implemented yet:

- Native ESP32 WebSocket transport
- Real ESP32 discovery beyond an explicit serial port path
- Reconnect and timeout state machine beyond the current single-command bridge flow
- Physical LED pin validation for ESP32 XX5R69
- Physical LCD driver/pin validation for ESP32-S3 Touch LCD 1.47-M

## Suggested Next Phase

1. Implement `apps/mock-server` WebSocket endpoint using the core contracts.
2. Implement a terminal `EndpointTransportClient` that talks to the mock server.
3. Add ESP32 command messages:
   - `device.ping`
   - `telemetry.getSnapshot`
   - `led.toggle`
   - `esp32.pin.read`
   - `esp32.pin.write`
   - `esp32.serial.send`
4. Replace local mock connection state with the transport client gradually.
5. Replace the local serial bridge with native ESP32 network transport when the firmware side is ready.

## Future Platform Timing

Tauri, Electron, and Web should come after the ESP32 mock/real transport boundary is stable.

Those platforms are better places for user-customizable workspace editing, but they should not define the low-level communication API.
