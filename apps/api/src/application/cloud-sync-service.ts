import {
	type Clock,
	AuthRequiredError,
	ProviderMirror,
	type LinkStore,
	type Links,
	NO_LINKS,
} from "@atd/core";
import type { ConnectedAccount } from "../domain/connected-account";
import type { ConnectedAccountRepository } from "../domain/connected-account-repository";
import type { SyncStateRepository } from "../domain/sync-state-repository";
import type { AccountSecrets, ProviderSource } from "./account-service";
import type { ChangeNotifier } from "./change-notifier";
import { CloudHub, type CloudHubDependencies } from "./cloud-hub";

export const LEASE_MS = 5 * 60_000;

export class AccountLinkStore implements LinkStore {
	constructor(
		private readonly state: SyncStateRepository,
		private readonly ownerId: string,
		private readonly accountId: string,
	) {}

	async load(providerId: string): Promise<Links> {
		const stored = await this.state.load(this.ownerId, this.accountId);
		return stored?.providerId === providerId ? stored.links : NO_LINKS;
	}

	save(providerId: string, links: Links): Promise<void> {
		return this.state.save(this.ownerId, this.accountId, { providerId, links });
	}

	clear(): Promise<void> {
		return this.state.forget(this.ownerId, this.accountId);
	}
}

export interface CloudSyncDependencies {
	readonly accounts: ConnectedAccountRepository;
	readonly state: SyncStateRepository;
	readonly secrets: AccountSecrets;
	readonly providers: ProviderSource;
	readonly hub: CloudHubDependencies;
	readonly notifier: Pick<ChangeNotifier, "notify">;
	readonly clock: Clock;
	readonly report: (message: string) => void;
}

export class CloudSyncService {
	constructor(private readonly dependencies: CloudSyncDependencies) {}

	async syncAll(): Promise<void> {
		for (const ownerId of await this.dependencies.accounts.owners()) {
			try {
				await this.syncOwner(ownerId);
			} catch (error) {
				this.dependencies.report(`Cloud sync failed: ${String(error)}`);
			}
		}
	}

	async syncOwner(ownerId: string): Promise<boolean> {
		const { state, accounts, clock, hub: services, notifier } = this.dependencies;
		const now = clock.now();
		if (!(await state.lease(ownerId, now, new Date(now.getTime() + LEASE_MS)))) {
			return false;
		}
		const hub = new CloudHub(ownerId, services);
		try {
			await hub.advanceRepeats();
			for (const account of await accounts.list(ownerId)) {
				if (account.active) {
					await this.record(await this.mirror(hub, account));
					await hub.advanceRepeats();
				}
			}
		} finally {
			await state.release(ownerId);
			if (hub.changed) {
				await notifier.notify(ownerId);
			}
		}
		return true;
	}

	private async mirror(hub: CloudHub, account: ConnectedAccount): Promise<ConnectedAccount> {
		const { secrets, providers, state, clock, report } = this.dependencies;
		let current = account;
		try {
			const provider = providers.create(secrets.open(account), async (renewed) => {
				current = current.keep(secrets.seal(account.ownerId, account.id, renewed));
				await this.record(current);
			});
			await new ProviderMirror(
				hub,
				provider,
				new AccountLinkStore(state, account.ownerId, account.id),
			).run(account);
			return current.synced(clock.now());
		} catch (error) {
			report(`Cloud sync of a ${account.kind} account failed: ${String(error)}`);
			return current.failed(error instanceof AuthRequiredError ? "signInRequired" : "failed");
		}
	}

	private async record(account: ConnectedAccount): Promise<void> {
		const { accounts } = this.dependencies;
		const latest = await accounts.findById(account.ownerId, account.id);
		if (latest !== null) {
			await accounts.save(account.direct(latest));
		}
	}
}
