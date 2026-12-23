# Backlog

I’ll start working on these items once there’s clear interest from people who would use tcp-mqtt. I realize this is a niche tool and it may never find much of an audience. If that happens, I’m happy for it to stay a pet project.

- [ ] **Dark theme.** Add a dark theme to the extension popup, including its forms, status indicators, and monitor.
- [ ] **Connection status on the toolbar icon.** Update the extension icon or badge as the connection starts, succeeds, disconnects, or fails.
- [ ] **Custom broker certificate.** Allow users to add a custom certificate for TLS connections to an MQTT broker.
- [ ] **Video demo.** Record how to install the native host, start the bridge, and connect a web MQTT client to a TCP broker.
- [ ] **Native host flow diagram.** Show how the extension starts the host, sends commands through Native Messaging, and forwards MQTT traffic between WebSocket and TCP. Include how the host closes the listener and connections.
- [ ] **Windows ARM64 and Linux ARM64 support.** Build and publish native host binaries for both platforms and support them in the install and uninstall commands.
- [ ] **Shorter download commands.** Provide a short command per platform for installing and uninstalling the host. Fetch the relevant script and binary from GitHub.
- [ ] **Project website.** Build a site with an overview, installation instructions, the demo, and links to the repository.
