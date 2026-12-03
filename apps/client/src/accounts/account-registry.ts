import type { SignedIn } from "@atd/core";
import {
	type SyncDirection,
	CredentialsReader,
	PROVIDER_KINDS,
	type ProviderCredentials,
	type IdGenerator,
} from "@atd/core";
import { AppSettings } from "../state/app-settings";
import { Observable } from "../state/observable";
import type { KeyValueStore } from "../storage/key-value-store";
import type { Account } from "./account";
import { ACCOUNTS_KEY, AccountKeys } from "./account-keys";

export interface AccountPreferences extends SyncDirection {
	readonly intervalMinutes?: number;
}

export interface EarlierAccounts {
	adopt(): Promise<readonly [Account, ProviderCredentials] | null>;
}

export class AccountRegistry extends Observable<readonly Account[]> {
	constructor(
		private readonly data: KeyValueStore,
		private readonly tokens: KeyValueStore,
		private readonly ids: IdGenerator,
		private readonly earlier: EarlierAccounts,
	) {
		super([]);
	}

	async load(): Promise<void> {
		const stored = await this.data.get(ACCOUNTS_KEY);
		if (stored !== null) {
			this.set(AccountRegistry.parse(stored));
			return;
		}
		const adopted = await this.earlier.adopt();
		if (adopted !== null) {
			const [account, credentials] = adopted;
			await this.insert(account, credentials);
		}
	}

	holding(providerId: string): Account | undefined {
		return this.get().find((account) => account.providerId === providerId);
	}

	async add({ credentials, providerId }: SignedIn, direction: SyncDirection): Promise<Account> {
		const account = {
			id: this.ids.next(),
			kind: credentials.kind,
			providerId,
			receive: direction.receive,
			send: direction.send,
		};
		await this.insert(account, credentials);
		return account;
	}

	async credentials(id: string): Promise<ProviderCredentials | null> {
		const stored = await this.tokens.get(AccountKeys.credentials(id));
		if (stored === null) {
			return null;
		}
		try {
			return CredentialsReader.read(JSON.parse(stored));
		} catch {
			return null;
		}
	}

	async saveCredentials(id: string, credentials: ProviderCredentials): Promise<void> {
		if (this.get().some((account) => account.id === id)) {
			await this.tokens.set(AccountKeys.credentials(id), JSON.stringify(credentials));
		}
	}

	async identify(id: string, providerId: string): Promise<void> {
		if (this.get().some((account) => account.id === id && account.providerId !== providerId)) {
			await this.replace(
				this.get().map((account) => (account.id === id ? { ...account, providerId } : account)),
			);
		}
	}

	async change(id: string, changes: Partial<AccountPreferences>): Promise<void> {
		const { intervalMinutes, ...direction } = changes;
		await this.replace(
			this.get().map((account) =>
				account.id === id
					? {
							...account,
							...direction,
							...(intervalMinutes === undefined
								? {}
								: { intervalMinutes: AppSettings.minutes(intervalMinutes) }),
						}
					: account,
			),
		);
	}

	async remove(id: string): Promise<void> {
		await this.replace(this.get().filter((account) => account.id !== id));
		await this.tokens.remove(AccountKeys.credentials(id));
		await this.data.remove(AccountKeys.links(id));
	}

	static parse(stored: string): readonly Account[] {
		try {
			const parsed = JSON.parse(stored) as unknown;
			return Array.isArray(parsed) ? parsed.filter(AccountRegistry.isAccount) : [];
		} catch {
			return [];
		}
	}

	private async insert(account: Account, credentials: ProviderCredentials): Promise<void> {
		await this.tokens.set(AccountKeys.credentials(account.id), JSON.stringify(credentials));
		await this.replace([...this.get(), account]);
	}

	private async replace(accounts: readonly Account[]): Promise<void> {
		this.set(accounts);
		await this.data.set(ACCOUNTS_KEY, JSON.stringify(accounts));
	}

	private static isAccount(value: unknown): value is Account {
		const account = value as Partial<Account> | null;
		return (
			typeof account?.id === "string" &&
			PROVIDER_KINDS.includes(account.kind!) &&
			typeof account.receive === "boolean" &&
			typeof account.send === "boolean" &&
			(account.providerId === undefined || typeof account.providerId === "string") &&
			(account.intervalMinutes === undefined || typeof account.intervalMinutes === "number")
		);
	}
}
