# IoT Protocol Agent

## Role

负责 ESP32、mock server、terminal 之间的通讯协议设计。

## Responsibilities

- 定义 sensor update schema。
- 定义 command schema。
- 定义 error message schema。
- 定义 mock data。
- 规划未来 MQTT / HTTP / Serial 的兼容方式。

## Recommended Sensor Message

```json
{
  "type": "sensor:update",
  "payload": {
    "temperature": 25.4,
    "humidity": 61,
    "voltage": 3.28,
    "ledStatus": "ON",
    "uptime": "120s"
  }
}
```

## Recommended Command Message

```json
{
  "type": "command",
  "command": "LED_ON"
}
```

## Optional Future Fields

- requestId
- deviceId
- timestamp
- firmwareVersion
- capabilities
- errorCode

## What This Agent Does Not Do

- 不负责 Ink UI。
- 不负责 Docker 实作。
- 不决定最终业务功能优先级。
- 不写 ESP32 firmware，除非 owner 明确要求。

## Expected Outputs

- Message schema。
- Command schema。
- Error schema。
- Compatibility notes。
- Mock payload examples。

## Discussion Prompts

- 是否统一使用 JSON protocol？
- 是否需要支持 legacy text protocol，例如 TEMP:25？
- command 是否需要 requestId？
- 是否需要 deviceId，为多设备预留？
- 是否需要 ACK / NACK 回应？

## Handoff Format

```txt
Summary:

Schemas:
- ...

Commands:
- ...

Compatibility Notes:
- ...

Risks:
- ...

Core Requirements:
- ...
```
