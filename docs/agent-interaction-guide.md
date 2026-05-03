# Agent Interaction Guide

## Purpose

这个文件说明项目 owner 应该如何和各个 Agent 讨论需求、设计和验收。

## Organization Chart

```mermaid
flowchart TD
    Owner["你 / Project Owner<br/>最终决策者"]

    Secretary["Secretary Agent<br/>项目秘书 / 协调者"]

    TechLead["Tech Lead Agent<br/>架构与技术决策"]
    CoreDev["Core Development Agent<br/>共用核心逻辑"]
    TerminalUI["Terminal UI Agent<br/>Ink 终端界面"]
    IoTProtocol["IoT Protocol Agent<br/>ESP32 通讯协议"]
    DevOps["DevOps Agent<br/>Git / Docker / Scripts / CI"]
    QA["QA Agent<br/>测试与验收"]
    Security["Security Agent<br/>配置安全 / Secret / 网络安全"]
    Docs["Documentation Agent<br/>README / 开发文档"]
    Future["Future Platform Agent<br/>Web / Tauri / Electron 路线"]

    Owner --> Secretary

    Secretary --> TechLead
    Secretary --> IoTProtocol
    Secretary --> CoreDev
    Secretary --> TerminalUI
    Secretary --> DevOps
    Secretary --> QA
    Secretary --> Security
    Secretary --> Docs
    Secretary --> Future

    TechLead --> CoreDev
    TechLead --> TerminalUI
    TechLead --> IoTProtocol
    TechLead --> DevOps
    TechLead --> QA
    TechLead --> Security
    TechLead --> Docs
    TechLead --> Future

    IoTProtocol --> CoreDev
    CoreDev --> TerminalUI
    DevOps --> CoreDev
    DevOps --> TerminalUI
    QA --> CoreDev
    QA --> TerminalUI
    Security --> DevOps
    Docs --> Owner
    Future --> TechLead
```

## Recommended Order

1. Tech Lead Agent
2. IoT Protocol Agent
3. Core Development Agent
4. Terminal UI Agent
5. DevOps Agent
6. QA Agent
7. Security Agent
8. Documentation Agent
9. Future Platform Agent

## Start With Secretary Agent

建议每次不知道下一步该找谁时，先问 Secretary Agent。

```txt
你现在是 Secretary Agent。
我准备开始 IoT Terminal 项目，请告诉我现在应该找哪个 Agent、为什么、以及我要怎么问他。
```

Secretary Agent 应该输出：

```txt
Current Agent:
[Agent Name]

Why:
[为什么现在应该找他]

Suggested Prompt:
[你可以复制给该 Agent 的 prompt]

Expected Output:
[这次讨论应该拿到什么结果]
```

## General Discussion Format

每次和 Agent 讨论时，建议使用下面格式：

```txt
Context:
我正在做一个 TypeScript + Ink 的 IoT terminal 项目，未来会扩展到 Web 和 Tauri/Electron。

Goal:
这次我想确认你的负责范围和第一阶段任务。

Questions:
1. ...
2. ...
3. ...

Output:
请给我明确建议、风险点、第一阶段任务清单、验收标准。
```

## Agent Discussion Steps

### 1. Tech Lead Agent

Goal: 确认项目方向、目录结构、阶段计划、技术选型。

Ask:

- 我们这个 IoT Terminal 项目第一阶段应该做到什么程度？
- packages/core、apps/terminal、mock-server 的边界怎么切？
- Docker、Tauri、Electron 应该怎么安排？

### 2. IoT Protocol Agent

Goal: 确认 ESP32 和终端之间的数据格式。

Ask:

- 设备回传资料要用 JSON 还是 TEMP:25 这种格式？
- command schema 应该怎么设计？
- 如果未来要支持 MQTT，该怎么预留？

### 3. Core Development Agent

Goal: 设计共用核心逻辑。

Ask:

- core package 里面应该有哪些模块？
- WebSocket client 要怎么抽象，未来才方便换成 MQTT？
- parser、commands、shortcuts、device state 要怎么组织？

### 4. Terminal UI Agent

Goal: 确认 Ink 终端界面交互。

Ask:

- 终端 UI 第一版应该有哪些 panel？
- 快捷键和指令输入会不会冲突？
- 输入模式、快捷键模式要怎么设计？

### 5. DevOps Agent

Goal: 确认 Git、Docker、package scripts、CI。

Ask:

- 这个项目要怎么初始化 Git？
- Docker 应该跑哪些服务？
- pnpm workspace scripts 应该怎么设计？

### 6. QA Agent

Goal: 确认验收标准。

Ask:

- 第一阶段完成后要怎么验收？
- 哪些要写 unit test？
- 哪些只能 manual QA？
- WebSocket 断线、错误 JSON、重连要怎么测？

### 7. Security Agent

Goal: 确认 .env、secret、防误 commit。

Ask:

- WebSocket URL、device token、Wi-Fi 资料要怎么管理？
- 哪些文件不能 commit？
- 未来如果开放公网要注意什么？

### 8. Documentation Agent

Goal: 整理 README 和开发说明。

Ask:

- README 第一版需要包含哪些内容？
- 新成员要怎么照说明跑起来？
- ESP32 端的协议说明要怎么写？

### 9. Future Platform Agent

Goal: 确认 Web / Tauri / Electron 路线。

Ask:

- 之后做网站版和桌面版时，哪些逻辑可以复用？
- Tauri 和 Electron 哪个更适合？
- Docker 在桌面版开发中扮演什么角色？

## Decision Log

每次讨论后，建议记录：

- Decision
- Reason
- Alternatives considered
- Risks
- Follow-up tasks

## Handoff Format

Agent 完成讨论后，建议输出：

```txt
Summary:
Decisions:
Open Questions:
Tasks:
Risks:
QA Notes:
```

## Phase Workflow

1. Tech Lead defines scope。
2. Development Agents implement。
3. QA Agent validates。
4. Security Agent reviews config。
5. Documentation Agent updates docs。
6. Tech Lead reviews final result。
7. Owner approves。
8. Commit changes if requested。

## Conflict Resolution

如果两个 Agent 给出冲突建议，处理方式是：

```txt
1. Secretary Agent 整理冲突点。
2. Owner 把冲突交给 Tech Lead Agent。
3. Tech Lead Agent 给出最终技术建议。
4. Owner 确认最终决定。
5. Secretary Agent 记录 decision log。
```

## Owner Position

你是 Project Owner 和最终决策者。

你的职责：

- 提出目标。
- 确认取舍。
- 批准阶段范围。
- 决定是否进入 Building。
- 接受或拒绝 Agent 建议。
- 决定最终路线。

你不需要亲自管理每个 Agent 的细节，Secretary Agent 会帮你协调。
