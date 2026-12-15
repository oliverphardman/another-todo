import { MCP_PORT } from "../../src/mcp/mcp-endpoint";
import type { McpListener, McpReply, McpRequest } from "../../src/mcp/mcp-listener";

export class FakeMcpListener implements McpListener {
	available = true;
	port: number | null = null;
	blocked = false;
	private secrets = 0;
	private requests = 0;
	private waiting: {
		resolve: (request: McpRequest | null) => void;
		reject: (error: Error) => void;
	} | null = null;
	private readonly replies = new Map<number, (reply: McpReply) => void>();

	async start(port: number): Promise<void> {
		if (this.blocked) {
			throw new Error("Address in use");
		}
		this.port = port;
	}

	nextRequest(): Promise<McpRequest | null> {
		return new Promise((resolve, reject) => (this.waiting = { resolve, reject }));
	}

	respond(id: number, reply: McpReply): void {
		this.replies.get(id)!(reply);
	}

	async stop(): Promise<void> {
		this.port = null;
		this.waiting?.resolve(null);
		this.waiting = null;
	}

	async secret(): Promise<string> {
		this.secrets += 1;
		return `secret-${this.secrets}`;
	}

	break(): void {
		this.waiting!.reject(new Error("gone"));
	}

	send(token: string, body: unknown, head?: string): Promise<McpReply> {
		const id = (this.requests += 1);
		const request = {
			id,
			head: head ?? FakeMcpListener.head(token),
			body: JSON.stringify(body),
		};
		const reply = new Promise<McpReply>((resolve) => this.replies.set(id, resolve));
		this.waiting!.resolve(request);
		return reply;
	}

	static head(token: string, extra: readonly string[] = [], line = "POST /mcp HTTP/1.1"): string {
		return [line, `Host: 127.0.0.1:${MCP_PORT}`, `Authorization: Bearer ${token}`, ...extra].join(
			"\r\n",
		);
	}
}
