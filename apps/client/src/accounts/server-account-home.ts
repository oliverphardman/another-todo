import type { ProviderKind, SignedIn } from "@atd/core";
import type { AuthStatus } from "../auth/authentication-service";
import type { CloudAccounts } from "../cloud/cloud-accounts";
import type { EncryptionService } from "../encryption/encryption-service";
import type { AppSettings } from "../state/app-settings";
import type { Connectivity } from "../state/connectivity";
import type { Observable } from "../state/observable";
import type { LocalDatabase } from "../storage/local-database";
import type { SyncCoordinator } from "../sync/sync-coordinator";
import type { AccountHome, LinkOutcome } from "./account-home";
import type { AccountRegistry } from "./account-registry";

export interface ServerHomeDependencies {
	readonly platform: string;
	readonly registry: Pick<AccountRegistry, "get" | "holding" | "credentials">;
	readonly forget: (accountId: string) => Promise<void>;
	readonly cloud: Pick<CloudAccounts, "available" | "get" | "refresh" | "connect">;
	readonly encryption: Pick<EncryptionService, "get" | "subscribe">;
	readonly settings: Pick<AppSettings, "get">;
	readonly auth: Observable<AuthStatus>;
	readonly connectivity: Connectivity;
	readonly sync: Pick<SyncCoordinator, "get" | "subscribe">;
	readonly database: Pick<LocalDatabase, "get">;
}

export class ServerAccountHome implements AccountHome {
	private readonly attempted = new Set<string>();
	private running: Promise<void> | null = null;
	private unwatch: (() => void)[] = [];

	constructor(private readonly dependencies: ServerHomeDependencies) {}

	get syncs(): boolean {
		const { cloud, encryption } = this.dependencies;
		const { phase } = encryption.get();
		return cloud.available && phase !== "on" && phase !== "locked";
	}

	accepts(kind: ProviderKind): boolean {
		return this.syncs && !(kind === "microsoft" && this.dependencies.platform === "web");
	}

	async holds(kind: ProviderKind): Promise<boolean> {
		const { registry, cloud } = this.dependencies;
		await cloud.refresh();
		return [...registry.get(), ...cloud.get().accounts].some((account) => account.kind === kind);
	}

	async keep({ credentials, providerId }: SignedIn, accountId?: string): Promise<LinkOutcome> {
		const { registry, cloud, settings, forget } = this.dependencies;
		const existing = cloud.get().accounts.find((account) => account.id === accountId);
		if (!(await cloud.connect(credentials, existing ?? settings.get().sync, existing?.id))) {
			return "failed";
		}
		const local = registry.holding(providerId);
		if (local !== undefined) {
			await forget(local.id);
		}
		return "done";
	}

	async move(accountId: string): Promise<boolean> {
		const { registry, cloud, forget } = this.dependencies;
		const account = registry.get().find((candidate) => candidate.id === accountId);
		const credentials = await registry.credentials(accountId);
		if (account === undefined || credentials === null || !this.accepts(account.kind)) {
			return false;
		}
		const moved = await cloud.connect(credentials, account, account.id);
		if (moved) {
			await forget(account.id);
		}
		return moved;
	}

	start(): void {
		this.stop();
		const { auth, connectivity, encryption, sync } = this.dependencies;
		const resume = () => void this.handOver();
		const retry = () => {
			this.attempted.clear();
			resume();
		};
		this.unwatch = [
			auth.subscribe(retry),
			connectivity.subscribe(retry),
			encryption.subscribe(resume),
			sync.subscribe(resume),
		];
		retry();
	}

	stop(): void {
		for (const unwatch of this.unwatch.splice(0)) {
			unwatch();
		}
	}

	handOver(): Promise<void> {
		this.running ??= this.deliver().finally(() => {
			this.running = null;
		});
		return this.running;
	}

	private get ready(): boolean {
		const { auth, connectivity, sync, database } = this.dependencies;
		const { phase, lastSyncedAt } = sync.get();
		return (
			this.syncs &&
			auth.get() === "signedIn" &&
			connectivity.isOnline() &&
			phase === "idle" &&
			lastSyncedAt !== null &&
			database.get().outbox.length === 0
		);
	}

	private async deliver(): Promise<void> {
		const { registry, cloud, forget } = this.dependencies;
		const pending = registry.get().filter((account) => !this.attempted.has(account.id));
		if (pending.length === 0 || !this.ready) {
			return;
		}
		await cloud.refresh();
		if (cloud.get().error !== null) {
			return;
		}
		for (const { id, providerId } of pending) {
			this.attempted.add(id);
			const held =
				providerId !== undefined &&
				cloud.get().accounts.some((account) => account.providerId === providerId);
			await (held ? forget(id) : this.move(id));
		}
	}
}
