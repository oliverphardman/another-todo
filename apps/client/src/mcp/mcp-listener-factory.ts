import { DesktopMcpListener } from "./desktop-mcp-listener";
import type { McpListener } from "./mcp-listener";

export function createMcpListener(): McpListener {
	return new DesktopMcpListener(undefined);
}
