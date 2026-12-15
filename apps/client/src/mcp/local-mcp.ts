import type { AuthStatus } from "../auth/authentication-service";
import { Observable } from "../state/observable";
import type { KeyValueStore } from "../storage/key-value-store";
import { MCP_PORT, type McpEndpoint } from "./mcp-endpoint";
import { MCP_SETTINGS_KEY, MCP_TOKEN_KEY } from "./mcp-keys";
import type { McpListener } from "./mcp-listener";

export type McpStatus = "off" | "listening" | "failed";

export interface LocalMcpState {
	readonly enabled: boolean;
	readonly status: McpStatus;
	readonly token: string | null;
}

export interface LocalMcpDependencies {
	readonly listener: McpListener;
	readonly endpoint: McpEndpoint;
	readonly auth: Observable<AuthStatus>;
	readonly data: KeyValueStore;
	readonly tokens: KeyValueStore;
}

export class LocalMcp extends Observable<LocalMcpState> {
	private active = false;
	private unwatch: () => void = () => undefined;
	private changes: Promise<void> = Promise.resolve();

	constructor(private readonly dependencies: LocalMcpDependencies) {
		super({ enabled: false, status: "off", token: null });
	}

	get available(): boolean {
		return this.dependencies.listener.available;
	}

	async load(): Promise<void> {
		if (!this.available) {
			return;
		}
		const { data, tokens } = this.dependencies;
		const [enabled, token] = await Promise.all([
			data.get(MCP_SETTINGS_KEY),
			tokens.get(MCP_TOKEN_KEY),
		]);
		this.set({ ...this.get(), enabled: enabled === "true" && token !== null, token });
	}

	start(): Promise<void> {
		this.active = true;
		this.unwatch = this.dependencies.auth.subscribe(() => void this.reconcile());
		return this.reconcile();
	}

	stop(): Promise<void> {
		this.active = false;
		this.unwatch();
		return this.reconcile();
	}

	async setEnabled(enabled: boolean): Promise<void> {
		const token = this.get().token ?? (await this.createToken());
		await this.dependencies.data.set(MCP_SETTINGS_KEY, String(enabled));
		this.set({ ...this.get(), enabled, token });
		await this.reconcile();
	}

	async resetToken(): Promise<void> {
		const token = await this.createToken();
		this.set({ ...this.get(), token });
	}

	private async createToken(): Promise<string> {
		const token = await this.dependencies.listener.secret();
		await this.dependencies.tokens.set(MCP_TOKEN_KEY, token);
		return token;
	}

	private reconcile(): Promise<void> {
		this.changes = this.changes.then(() => this.apply());
		return this.changes;
	}

	private async apply(): Promise<void> {
		const { listener, auth } = this.dependencies;
		const wanted = this.active && this.get().enabled && auth.get() === "signedIn";
		const listening = this.get().status === "listening";
		if (wanted && !listening) {
			try {
				await listener.start(MCP_PORT);
			} catch {
				this.set({ ...this.get(), status: "failed" });
				return;
			}
			this.set({ ...this.get(), status: "listening" });
			void this.serve().catch(() => this.set({ ...this.get(), status: "failed" }));
		} else if (!wanted) {
			if (listening) {
				await listener.stop();
			}
			this.set({ ...this.get(), status: "off" });
		}
	}

	private async serve(): Promise<void> {
		const { listener, endpoint } = this.dependencies;
		for (;;) {
			const request = await listener.nextRequest();
			if (request === null) {
				return;
			}
			listener.respond(request.id, await endpoint.answer(request, this.get().token!));
		}
	}
}
