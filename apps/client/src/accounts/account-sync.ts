import {
	AuthRequiredError,
	MirrorFailures,
	ProviderMirror,
	ProviderSignIn,
	type MirrorFailure,
	type MirrorHub,
	type ProviderCredentials,
	type ProviderFactory,
	type ProviderKind,
	type SignedIn,
	type SyncDirection,
} from "@atd/core";
import type { AppSettings } from "../state/app-settings";
import type { Connectivity } from "../state/connectivity";
import { Observable } from "../state/observable";
import type { Account } from "./account";
import type { AccountAuthorizers } from "./account-authorizer";
import type { AccountRegistry } from "./account-registry";
import type { LinkLedger } from "./link-ledger";

export interface CloudDestination {
	connect(credentials: ProviderCredentials, direction: SyncDirection, id: string): Promise<boolean>;
}

export type AccountStatus = "idle" | "syncing" | MirrorFailure;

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

interface Timer {
	readonly minutes: number;
	readonly handle: ReturnType<typeof setInterval>;
}

export class AccountSync extends Observable<AccountStatuses> {
	private readonly mirrors = new Map<string, ProviderMirror>();
	private readonly timers = new Map<string, Timer>();
	private readonly queued = new Set<string>();
	private readonly known = new Map<string, string>();
	private running: Promise<void> | null = null;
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
		this.known.clear();
		this.reschedule();
		this.unwatch = [
			registry.subscribe(() => {
				this.reschedule();
				for (const account of registry.get()) {
					const state = `${account.receive}:${account.send}`;
					if (this.known.get(account.id) !== state) {
						this.known.set(account.id, state);
						void this.syncNow(account.id);
					}
				}
			}),
			connectivity.subscribe(() => void this.syncNow()),
			settings.subscribe(() => this.reschedule()),
		];
		for (const account of registry.get()) {
			this.known.set(account.id, `${account.receive}:${account.send}`);
		}
		void this.syncNow();
	}

	stop(): void {
		for (const { handle } of this.timers.values()) {
			clearInterval(handle);
		}
		this.timers.clear();
		for (const unwatch of this.unwatch.splice(0)) {
			unwatch();
		}
	}

	async signIn(kind: ProviderKind, secret?: string): Promise<SignedIn | null> {
		const { authorizers, factory } = this.dependencies;
		try {
			const credentials = await authorizers.for(kind).authorize(secret);
			return credentials === null ? null : await ProviderSignIn.verify(factory, credentials);
		} catch {
			return null;
		}
	}

	async link(signedIn: SignedIn): Promise<void> {
		const { registry, settings } = this.dependencies;
		const existing = registry.holding(signedIn.providerId);
		if (existing === undefined) {
			const { receive, send } = settings.get().sync;
			await registry.add(signedIn, { receive, send });
		} else {
			await this.renew(existing.id, signedIn);
		}
	}

	async reconnect(accountId: string, signedIn: SignedIn): Promise<boolean> {
		const account = this.dependencies.registry.get().find(({ id }) => id === accountId);
		if (
			account === undefined ||
			(account.providerId ?? signedIn.providerId) !== signedIn.providerId
		) {
			return false;
		}
		await this.renew(accountId, signedIn);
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

	syncNow(accountId?: string): Promise<void> {
		const { registry, connectivity } = this.dependencies;
		if (connectivity.isOnline()) {
			for (const account of registry.get()) {
				if (
					(accountId === undefined || account.id === accountId) &&
					(account.receive || account.send)
				) {
					this.queued.add(account.id);
					this.mark(account.id, "syncing");
				}
			}
		}
		if (this.running === null && this.queued.size > 0) {
			this.running = this.drain().finally(() => {
				this.running = null;
			});
		}
		return this.running ?? Promise.resolve();
	}

	private async renew(accountId: string, { credentials, providerId }: SignedIn): Promise<void> {
		const { registry } = this.dependencies;
		await registry.saveCredentials(accountId, credentials);
		await registry.identify(accountId, providerId);
		this.mirrors.delete(accountId);
		void this.syncNow(accountId);
	}

	private async drain(): Promise<void> {
		const { registry, refresh } = this.dependencies;
		while (this.queued.size > 0) {
			const batch = [...this.queued];
			this.queued.clear();
			await refresh();
			for (const id of batch) {
				const account = registry.get().find((candidate) => candidate.id === id);
				if (account === undefined) {
					continue;
				}
				try {
					await registry.identify(id, await (await this.mirror(account)).run(account));
					this.mark(id, "idle");
				} catch (error) {
					this.mark(id, MirrorFailures.of(error));
				}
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

	private reschedule(): void {
		const { registry, settings } = this.dependencies;
		const accounts = registry.get();
		for (const [id, timer] of this.timers) {
			if (!accounts.some((account) => account.id === id)) {
				clearInterval(timer.handle);
				this.timers.delete(id);
			}
		}
		for (const account of accounts) {
			const minutes = account.intervalMinutes ?? settings.get().sync.intervalMinutes;
			const existing = this.timers.get(account.id);
			if (existing?.minutes !== minutes) {
				clearInterval(existing?.handle);
				this.timers.set(account.id, {
					minutes,
					handle: setInterval(() => void this.syncNow(account.id), minutes * MINUTE_MS),
				});
			}
		}
	}
}
