import { NativeModules } from "react-native";
import { DesktopMcpListener, type DesktopMcpModule } from "./desktop-mcp-listener";
import type { McpListener } from "./mcp-listener";

export function createMcpListener(): McpListener {
	return new DesktopMcpListener(NativeModules.AnotherToDoMcp as DesktopMcpModule | undefined);
}
