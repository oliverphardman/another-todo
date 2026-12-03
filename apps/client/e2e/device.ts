import { AppConfigReader, type AppConfig } from "../src/config/app-config";
import { ServerSessions, type ServerSession } from "../src/config/server-session";
import { createContainer, type Container } from "../src/container";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { ManualConnectivity, RecordingSoundPlayer } from "../test/support/fakes";

export class Device {
	readonly data = new MemoryKeyValueStore();
	readonly tokens = new MemoryKeyValueStore();
	readonly session: ServerSession;
	app!: Container;

	constructor() {
		this.session = ServerSessions.create(
			AppConfigReader.read({}, "android", undefined, undefined),
			this.data,
			this.tokens,
		);
	}

	async withoutServer(): Promise<this> {
		await this.session.useDevice();
		return this.open();
	}

	async connect(url: string): Promise<this> {
		await this.session.connect(url);
		await this.open();
		if (this.app.auth.get() !== "signedOut") {
			throw new Error("A new server must ask for sign-in");
		}
		await this.app.auth.signInWithPassword({
			username: "admin",
			password: "end-to-end-password",
		});
		await this.sync();
		return this;
	}

	async sync(): Promise<void> {
		await this.app.sync.syncNow();
		await this.app.sync.syncNow();
	}

	titles(): string[] {
		return this.app.store
			.get()
			.tasks.map((task) => task.title)
			.sort();
	}

	private async open(): Promise<this> {
		const state = this.session.get();
		if (state.status !== "ready") {
			throw new Error(`The server is ${state.status}`);
		}
		const config: AppConfig = state.config;
		this.app = createContainer(config, {
			platform: "android",
			server: this.session,
			dataStore: this.data,
			tokenStore: this.tokens,
			connectivity: new ManualConnectivity(),
			sounds: new RecordingSoundPlayer(),
		});
		await this.app.database.load();
		await this.app.settings.load();
		await this.app.registry.load();
		await this.app.auth.restore();
		return this;
	}
}
