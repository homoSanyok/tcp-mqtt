# Backlog

I’ll start working on these items once there’s clear interest from people who would use tcp-mqtt. I realize this is a niche tool and it may never find much of an audience. If that happens, I’m happy for it to stay a pet project.

- [x] **Trusted web MQTT clients.** Ship a list of trusted web MQTT client origins and let users add or remove entries in the extension. The native host trusts `localhost` and `127.0.0.1` automatically over HTTP and HTTPS on any port. For other hosts, the `Origin` must exactly match a list entry. Handshakes with a missing, `null`, or untrusted origin are rejected. See [RFC 6455, section 10.2](https://www.rfc-editor.org/rfc/rfc6455.html#section-10.2).
- [ ] **MQTT client connection isolation.** Review which bundled web clients are trusted by default and let users disable automatic trust for loopback origins. Handle broker connection failures per client so a rejected login leaves other clients connected.
- [x] **Release artifact verification.** Verify the checksums of downloaded install and uninstall scripts before running them. Before launching the native host, verify signed build provenance that links the binary's checksum to the expected commit in the project's GitHub repository. Stop if verification fails.
- [x] **TLS support for broker connections.** Allow the bridge to connect to an MQTT broker over TLS and verify the broker's certificate.
- [x] **MQTT credentials from the client.** Remove the username and password fields from the extension popup and forward the credentials supplied by the MQTT client in its CONNECT packet. This keeps users from having to enter their broker credentials in the extension.
- [x] **Custom broker certificate.** Allow users to add a custom certificate for TLS connections to an MQTT broker.
- [ ] **Windows ARM64 and Linux ARM64 support.** Build and publish native host binaries for both platforms and support them in the install and uninstall commands.
- [ ] **Connection status on the toolbar icon.** Update the extension icon or badge as the connection starts, succeeds, disconnects, or fails.
- [x] **Shorter download commands.** Provide a short command per platform for installing and uninstalling the host. Fetch the relevant script and binary from GitHub.
- [ ] **Video demo.** Record how to install the native host, start the bridge, and connect a web MQTT client to a TCP broker.
- [ ] **Native host flow diagram.** Show how the extension starts the host, sends commands through Native Messaging, and forwards MQTT traffic between WebSocket and TCP. Include how the host closes the listener and connections.
- [ ] **Project website.** Build a site with an overview, installation instructions, the demo, and links to the repository.
- [ ] **Dark theme.** Add a dark theme to the extension popup, including its forms, status indicators, and monitor.
