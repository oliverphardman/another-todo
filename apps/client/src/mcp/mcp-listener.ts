export interface McpRequest {
	readonly id: number;
	readonly head: string;
	readonly body: string;
}

export interface McpReply {
	readonly status: number;
	readonly body: string;
}

export interface McpListener {
	readonly available: boolean;
	start(port: number): Promise<void>;
	nextRequest(): Promise<McpRequest | null>;
	respond(id: number, reply: McpReply): void;
	stop(): Promise<void>;
	secret(): Promise<string>;
}
