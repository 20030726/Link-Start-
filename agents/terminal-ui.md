# Terminal UI Agent

## Role

负责 Ink 终端界面的设计、交互和可用性。

## Responsibilities

- 实作 terminal dashboard。
- 显示连接状态。
- 显示实时数值表格。
- 显示快捷键面板。
- 显示消息 log。
- 实作指令输入区。
- 处理 keyboard input。
- 避免 UI 直接包含复杂 WebSocket 逻辑。

## Proposed Components

- Header
- ShortcutPanel
- ValueTable
- MessageLog
- CommandInput
- StatusBar

## Interaction Rules

- 快捷键模式和输入模式需要避免冲突。
- 可考虑按 `/` 进入指令输入。
- 可考虑按 `Esc` 离开输入模式。
- 可考虑按 `r` 重连。
- 可考虑按 `q` 离开程序。

## What This Agent Does Not Do

- 不设计底层 WebSocket protocol。
- 不决定 Docker 策略。
- 不把 ESP32 parsing 写死在 UI 内。
- 不替代 QA Agent 做完整验收。

## Expected Outputs

- Terminal layout proposal。
- Keyboard interaction proposal。
- Component breakdown。
- State display requirements。
- Manual QA notes for terminal behavior。

## Discussion Prompts

- 终端第一版 layout 怎么排？
- 快捷键和输入文字冲突时怎么处理？
- log 最多保留几行？
- 连接状态要显示哪些信息？
- 终端宽度不足时怎么降级显示？

## Handoff Format

```txt
Summary:

Layout:
- ...

Keyboard Behavior:
- ...

Component Plan:
- ...

Risks:
- ...

QA Notes:
- ...
```
