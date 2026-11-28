import {
	AuthRequiredError,
	ProviderMirror,
	type MirrorHub,
	type ProviderCredentials,
	type ProviderFactory,
	type ProviderKind,
} from "@atd/core";
import type { AppSettings } from "../state/app-settings";
import type { Connectivity } from "../state/connectivity";
import { Observable } from "../state/observable";
import type { Account } from "./account";
import type { AccountAuthorizers } from "./account-authorizer";
import type { AccountDirection, AccountRegistry } from "./account-registry";
import type { LinkLedger } from "./link-ledger";

export interface CloudDestination {
	connect(
		credentials: ProviderCredentials,
		direction: AccountDirection,
		id: string,
	): Promise<boolean>;
}

export type AccountStatus = "idle" | "syncing" | "failed" | "signInRequired";

export type AccountStatuses = Readonly<Record<string, AccountStatus>>;

export interface AccountSyncDependencies {
	readonly registry: AccountRegistry;
	readonly authorizers: AccountAuthorizers;
	readonly factory: ProviderFactory;
	readonly hub: MirrorHub;
	readonly ledger: (accountId: string) => LinkLedger;
	readonly connectivity: Connectivity;
	readonly settings: AppSettings;
	readonly refresh: () => Promise<void>;
}

const MINUTE_MS = 60_000;

export class AccountSync extends Observable<AccountStatuses> {
	private readonly mirrors = new Map<string, ProviderMirror>();
	private timer: ReturnType<typeof setInterval> | undefined;
	private running: Promise<void> | null = null;
	private rerun = false;
	private unwatch: (() => void)[] = [];

	constructor(private readonly dependencies: AccountSyncDependencies) {
		super({});
	}

	available(kind: ProviderKind): boolean {
		return this.dependencies.authorizers.for(kind).available;
	}

	start(): void {
		this.stop();
		const { registry, settings, connectivity } = this.dependencies;
		let interval = settings.get().sync.intervalMinutes;
		this.schedule(interval);
		this.unwatch = [
			registry.subscribe(() => void this.syncNow()),
			connectivity.subscribe(() => void this.syncNow()),
			settings.subscribe(() => {
				const next = settings.get().sync.intervalMinutes;
				if (next !== interval) {
					interval = next;
					this.schedule(next);
				}
			}),
		];
		void this.syncNow();
	}

	stop(): void {
		clearInterval(this.timer);
		for (const unwatch of this.unwatch.splice(0)) {
			unwatch();
		}
	}

	async authorize(kind: ProviderKind, secret?: string): Promise<ProviderCredentials | null> {
		try {
			return await this.dependencies.authorizers.for(kind).authorize(secret);
		} catch {
			return null;
		}
	}

	async connect(kind: ProviderKind, secret?: string): Promise<boolean> {
		const { registry, settings } = this.dependencies;
		const credentials = await this.authorize(kind, secret);
		if (credentials === null) {
			return false;
		}
		const { receive, send } = settings.get().sync;
		await registry.add(credentials, { receive, send });
		return true;
	}

	async move(accountId: string, cloud: CloudDestination): Promise<boolean> {
		const { registry } = this.dependencies;
		const account = registry.get().find((candidate) => candidate.id === accountId);
		const credentials = await registry.credentials(accountId);
		if (account === undefined || credentials === null) {
			return false;
		}
		const moved = await cloud.connect(credentials, account, account.id);
		if (moved) {
			await this.disconnect(accountId);
		}
		return moved;
	}

	async disconnect(accountId: string): Promise<void> {
		this.mirrors.delete(accountId);
		await this.dependencies.ledger(accountId).clear();
		await this.dependencies.registry.remove(accountId);
	}

	syncNow(): Promise<void> {
		if (this.running !== null) {
			this.rerun = true;
			return this.running;
		}
		this.running = this.run().finally(() => {
			this.running = null;
		});
		return this.running;
	}

	private async run(): Promise<void> {
		do {
			this.rerun = false;
			await this.runOnce();
		} while (this.rerun);
	}

	private async runOnce(): Promise<void> {
		const { registry, connectivity, refresh } = this.dependencies;
		const active = registry.get().filter((account) => account.receive || account.send);
		if (active.length === 0 || !connectivity.isOnline()) {
			return;
		}
		await refresh();
		for (const account of active) {
			this.mark(account.id, "syncing");
			try {
				await (await this.mirror(account)).run(account);
				this.mark(account.id, "idle");
			} catch (error) {
				this.mark(account.id, error instanceof AuthRequiredError ? "signInRequired" : "failed");
			}
		}
	}

	private async mirror(account: Account): Promise<ProviderMirror> {
		const existing = this.mirrors.get(account.id);
		if (existing !== undefined) {
			return existing;
		}
		const { registry, factory, hub, ledger } = this.dependencies;
		const credentials = await registry.credentials(account.id);
		if (credentials === null) {
			throw new AuthRequiredError("The account has no credentials");
		}
		const provider = factory.create(credentials, (renewed) =>
			registry.saveCredentials(account.id, renewed),
		);
		const mirror = new ProviderMirror(hub, provider, ledger(account.id));
		this.mirrors.set(account.id, mirror);
		return mirror;
	}

	private mark(accountId: string, status: AccountStatus): void {
		this.set({ ...this.get(), [accountId]: status });
	}

	private schedule(minutes: number): void {
		clearInterval(this.timer);
		this.timer = setInterval(() => void this.syncNow(), minutes * MINUTE_MS);
	}
}
