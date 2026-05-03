# ESP Board Support

## Target Boards

The first ESP framework pass targets these board profiles:

- `ESP32 XX5R69`
- `ESP8266MOD NodeMCU V3`
- `ESP32-S3 Touch LCD 1.47-M`

## Current Scope

No external sensors are connected in this phase.

Implemented as mock/API contracts:

- Board profile definitions.
- LED capability metadata.
- LCD capability metadata for the ESP32-S3 Touch LCD board.
- Terminal ESP workspace panels for LED and LCD APIs.
- Mock command handling for LED and LCD commands.
- PlatformIO firmware skeletons under `firmware/`.

## LED API

Supported commands:

```txt
led.toggle
led.set on
led.set off
```

Notes:

- ESP8266MOD NodeMCU V3 built-in LED is modeled as GPIO2/D4 active-low.
- ESP32 XX5R69 built-in LED is supported as a configurable LED because the exact GPIO needs confirmation.
- ESP32-S3 Touch LCD board exposes LCD backlight as a controllable LED-style output.

## LCD API

Supported only on `ESP32-S3 Touch LCD 1.47-M` in the current profile set.

Supported commands:

```txt
esp32.lcd.print Hello from Terminal
esp32.lcd.clear
```

Current mock behavior:

- `esp32.lcd.print <text>` updates the terminal LCD text state.
- `esp32.lcd.clear` clears the terminal LCD text state.

## Next Hardware Work

Before real firmware integration, confirm:

- ESP32 XX5R69 built-in LED GPIO.
- ESP32-S3 Touch LCD driver IC.
- ESP32-S3 Touch LCD SPI pins.
- ESP32-S3 Touch LCD backlight pin.
- Preferred transport: WebSocket first, Serial fallback, or both.
