import type { McpServer, TaskBackend } from "@atd/core";
import type { McpReply, McpRequest } from "./mcp-listener";

export const MCP_PORT = 47823;
export const MCP_URL = `http://127.0.0.1:${MCP_PORT}/mcp`;

const LOCAL_HOSTS = [`127.0.0.1:${MCP_PORT}`, `localhost:${MCP_PORT}`];

export class McpEndpoint {
	constructor(
		private readonly server: McpServer,
		private readonly backend: TaskBackend,
	) {}

	async answer({ head, body }: McpRequest, token: string): Promise<McpReply> {
		const [requestLine = "", ...lines] = head.split("\r\n");
		const [method, path] = requestLine.split(" ");
		const headers = McpEndpoint.headers(lines);
		if (!LOCAL_HOSTS.includes(headers.get("host") ?? "") || headers.has("origin")) {
			return McpEndpoint.refusal(403, "Forbidden");
		}
		if (!McpEndpoint.matches(headers.get("authorization") ?? "", `Bearer ${token}`)) {
			return McpEndpoint.refusal(401, "Invalid or missing token");
		}
		if (path !== "/mcp") {
			return McpEndpoint.refusal(404, "Not found");
		}
		if (method !== "POST") {
			return McpEndpoint.refusal(405, "Method not allowed");
		}
		try {
			const reply = await this.server.process(this.backend, body);
			return reply === null
				? { status: 202, body: "" }
				: { status: 200, body: JSON.stringify(reply) };
		} catch {
			return McpEndpoint.refusal(500, "Internal server error");
		}
	}

	private static headers(lines: readonly string[]): ReadonlyMap<string, string> {
		return new Map(
			lines.map((line) => {
				const colon = line.indexOf(":");
				return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
			}),
		);
	}

	private static matches(given: string, expected: string): boolean {
		let difference = given.length ^ expected.length;
		for (let index = 0; index < expected.length; index += 1) {
			difference |= given.charCodeAt(index) ^ expected.charCodeAt(index);
		}
		return difference === 0;
	}

	private static refusal(status: number, error: string): McpReply {
		return { status, body: JSON.stringify({ error }) };
	}
}
