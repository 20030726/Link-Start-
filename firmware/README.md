# Firmware

Each supported ESP-family board has its own PlatformIO project.

## Boards

```txt
firmware/esp32-xx5r69
firmware/esp8266mod-nodemcu-v3
firmware/esp32s3-touch-lcd-1-47-m
```

## Upload

Run PlatformIO from the board folder you want to flash:

```bash
pio run -t upload
pio device monitor
```

Example:

```bash
cd firmware/esp8266mod-nodemcu-v3
pio run -t upload
pio device monitor
```

## Serial Commands

Common commands:

```txt
device.ping
telemetry.getSnapshot
led.toggle
led.set on
led.set off
```

LCD board commands:

```txt
esp32.lcd.print Hello from Terminal
esp32.lcd.clear
```

## Notes

- No external sensors are used in this phase.
- ESP32 XX5R69 LED pin is currently set to GPIO2 as a configurable placeholder.
- ESP8266MOD NodeMCU V3 LED is modeled as GPIO2/D4 active-low.
- ESP32-S3 Touch LCD firmware exposes the LCD API over Serial, but the hardware LCD driver is stubbed until the exact display driver and pinout are confirmed.
