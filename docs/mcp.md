# Connecting AI tools (MCP)

Another To Do speaks the [Model Context Protocol](https://modelcontextprotocol.io) in two places. Both offer the same tools to list, create, update, complete and delete tasks and lists.

## The macOS and Windows apps

The desktop apps can serve MCP themselves, with or without an ATD Server. If you are connected to one, we strongly recommend using [its MCP server](#the-atd-server) instead: it keeps working when the app is closed. Settings shows its address.

1. Open Settings and turn on **Allow AI tools to connect** under **AI tools (MCP)**.
2. Give your tool the address and token shown there. It must support MCP over HTTP with a custom header. In Claude Code:

```sh
claude mcp add --transport http another-todo http://127.0.0.1:47823/mcp \
  --header "Authorization: Bearer <token>"
```

- The app has to be running and signed in.
- Changes are made on the device, so they work offline and sync like any other change.
- Only programs on the same computer can connect, and requests from web pages are refused.
- Anyone with the token can read and change your tasks. **Create new token** replaces it at once.
- The token is stored unencrypted on the device, like the desktop apps' other sign-ins.
- Logging out or changing server turns this off.

The iOS, Android and web apps cannot serve MCP.

## The ATD Server

The server serves MCP at `<server URL>/mcp` and takes the same bearer access token as the REST API.
