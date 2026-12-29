# tcp-mqtt

## Overview

The extension lets existing web MQTT clients connect to brokers over a standard TCP port. It requires no changes to the website's code or WebSocket configuration on the broker.

## Release description

Always return the complete release description in a single fenced `markdown` code block so it can be copied directly.

Start the GitHub release description with a short English headline that summarizes the main change since the previous release. Add one bullet per relevant change and explain how the new behavior works. End with the download line, replacing `<version>` with the release version without the `v` prefix.

```markdown
<Short headline about the main change since the previous release>

- <What changed since the previous release and how it works now.>

Download `tcp-mqtt-<version>-chrome.zip` to install the extension.
```

## Code review guide

Read [BACKLOG.md](BACKLOG.md) before reviewing the project. Base findings on the behavior of the version under review. When a finding has a related backlog item, name the item in the report and state whether the fix is present in that version.

- The [Chromium extension](extension/) displays its UI in the [popup](extension/entrypoints/popup/) and exchanges commands with the host through [background.ts](extension/entrypoints/background.ts).
- In the [Go host](host/), [native.go](host/native.go) handles Chromium messages, [mqtt_connect.go](host/mqtt_connect.go) handles broker connections, and [mqtt_tunnel.go](host/mqtt_tunnel.go) forwards MQTT packets between WebSocket and TCP.
- The host starts in [main.go](host/main.go), which manages the process lifecycle. [installation.go](host/installation.go) contains the installation logic. The [platform scripts](scripts/) install and uninstall the host. Build and installation commands are in the [host README](host/README.md).

**Planned security changes**

- Require the WebSocket handshake `Origin` to match a trusted web MQTT client or an origin the user explicitly allows.
- Verify the checksums of the install and uninstall scripts before running them. Before launching the host binary, verify signed build provenance that ties its checksum to the expected GitHub commit.
- Add TLS for connections from the bridge to the broker and verify the broker's certificate.
- Remove the username and password fields from the popup and forward the credentials from the MQTT client's `CONNECT` packet to the broker.

## Architecture

The browser MQTT client connects to the local host over WebSocket. The host forwards MQTT packets between the WebSocket and the TCP connection to the broker. The extension controls the host via Chromium Native Messaging and displays the bridge address and connection status in the popup.

```text
tcp-mqtt/
├── extension/                         Chromium extension built with WXT
├── host/                              local Native Messaging host written in Go
└── site/                              project website directory
```

### Extension and website

Use the same module structure for the extension and the website. Put extension popup modules in `extension/entrypoints/popup/src/modules/` and website modules in `site/src/modules/`.

```text
src/
└── modules/
    └── module-name/                   feature module name in kebab-case
        ├── common/                    presentation code for the module
        │   ├── components/            components for specific screens and flows
        │   ├── shared/                components shared within the module
        │   ├── hooks/                 React hooks for the UI
        │   ├── constants/             constants for components and hooks
        │   └── types/                 UI types
        └── services/                  business logic and external API calls
```

Create subdirectories as their code is added. Put components shared across modules at the application level. The extension's base shadcn/ui components live in `extension/components/ui/`, and its shared utilities live in `extension/lib/`.

```text
extension/
├── components/
│   └── ui/                            base UI components
├── entrypoints/
│   ├── background.ts                  command exchange with the Go host
│   └── popup/
│       ├── index.html                 popup HTML entry point
│       ├── main.tsx                   React entry point
│       ├── global.css                 global styles and theme tokens
│       └── src/
│           ├── Layout.tsx             popup layout
│           ├── components/            popup sections and forms
│           ├── hooks/                 popup state and actions
│           └── shared/                elements shared across popup sections
├── lib/                               shared extension utilities
├── public/                            static files and icons
└── wxt.config.ts                      WXT configuration
```

The tree shows the current extension layout. Put feature modules in `src/modules/` as you extract them. Currently, `site/` contains only `.gitkeep`. When adding the website, use the same module structure and keep shared components, utilities, and static files at the website level.

### Host

The host builds as a single executable. Its source files currently live in the Go module root.

```text
host/
├── main.go                            process entry point and lifecycle
├── native.go                          Chromium Native Messaging protocol
├── installation.go                    host installation logic
├── local_wss.go                       local WSS configuration
├── websocket.go                       WebSocket connection handling
├── websocket_listener.go              local WebSocket listener
├── mqtt.go                            shared MQTT logic
├── mqtt_connect.go                    broker connection
├── mqtt_monitor.go                    MQTT monitoring
├── mqtt_tunnel.go                     MQTT forwarding between WebSocket and TCP
├── go.mod                             Go module and dependencies
├── go.sum                             dependency checksums
└── README.md                          host build, installation, and protocol
```

Group host code by responsibility as it grows. If a group of files needs its own Go package, put it under `host/internal/`.

```text
host/
├── main.go                            startup and package wiring
└── internal/
    ├── native/                        extension commands and message format
    ├── bridge/                        bridge lifecycle and local listener
    ├── mqtt/                          broker connections and MQTT handling
    └── installation/                  host registration and OS settings
```

Handle extension messages in `native`. Manage WebSocket connections and packet forwarding in `bridge`. Keep broker connection logic and MQTT handling in `mqtt`. Keep Native Messaging registration and OS settings in `installation`.

## Code style

### TypeScript

- Use ES modules and named exports. Re-export types with `export type`. You can use `import type` for symbols used only as types.
- Use `UpperCamelCase` for classes, interfaces, and type aliases. Use `lowerCamelCase` for functions and variables. Name interfaces for their roles and omit the `I` prefix.
- Use `interface` for named object shapes and `type` for unions.
- Rely on inference when local types are obvious. Annotate exported APIs where `isolatedDeclarations` requires explicit types.
- Prefer specific types. Use `unknown` for values of an unknown type and narrow the type before using the value. Explain when `any` is necessary.
- Use single quotes for regular string literals.

[Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)

### Go

- Format Go code with `gofmt`.
- Use `MixedCaps` for exported names and `mixedCaps` for other names, including constants. Preserve the casing of initialisms, as in `ClientID`, `clientID`, and `url`.
- Choose short, lowercase package names. Consider the package name when naming exported identifiers, as in `mqtt.Client`.
- Handle errors immediately. After an early `return` in an error branch, continue the main path without `else`.
- Write doc comments in complete sentences. Start the comment for an exported declaration with its name.

[Google Go Style Guide](https://google.github.io/styleguide/go/guide) · [Go Style Decisions](https://google.github.io/styleguide/go/decisions)
