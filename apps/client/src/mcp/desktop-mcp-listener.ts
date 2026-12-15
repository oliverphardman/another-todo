import type { McpListener, McpReply, McpRequest } from "./mcp-listener";

export interface DesktopMcpModule {
	start(port: number): Promise<void>;
	nextRequest(): Promise<McpRequest | null>;
	respond(id: number, status: number, body: string): void;
	stop(): Promise<void>;
	secret(): Promise<string>;
}

export class DesktopMcpListener implements McpListener {
	constructor(private readonly module: DesktopMcpModule | null | undefined) {}

	get available(): boolean {
		return this.module !== null && this.module !== undefined;
	}

	start(port: number): Promise<void> {
		return this.module!.start(port);
	}

	nextRequest(): Promise<McpRequest | null> {
		return this.module!.nextRequest();
	}

	respond(id: number, { status, body }: McpReply): void {
		this.module!.respond(id, status, body);
	}

	stop(): Promise<void> {
		return this.module!.stop();
	}

	secret(): Promise<string> {
		return this.module!.secret();
	}
}
