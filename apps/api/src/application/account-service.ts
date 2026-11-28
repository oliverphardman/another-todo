import {
	AuthRequiredError,
	CredentialsReader,
	ProviderUnavailableError,
	type CredentialSink,
	type ProviderCredentials,
	type TodoProvider,
} from "@atd/core";
import { ConnectedAccount, type AccountDirection } from "../domain/connected-account";
import type { ConnectedAccountRepository } from "../domain/connected-account-repository";
import { EntityId } from "../domain/entity-id";
import { NotFoundError, UnavailableError, ValidationError } from "../domain/errors";
import type { SyncStateRepository } from "../domain/sync-state-repository";
import type { CredentialVault } from "./credential-vault";
import type { EncryptionGate } from "./encryption-service";
import type { Clock, IdGenerator } from "./ports";

export interface ProviderSource {
	create(credentials: ProviderCredentials, persist?: CredentialSink): TodoProvider;
}

export interface AccountInput extends AccountDirection {
	readonly id?: unknown;
	readonly credentials?: unknown;
}

export const MAX_ACCOUNTS = 10;

export class AccountSecrets {
	constructor(private readonly vault: CredentialVault) {}

	seal(ownerId: string, accountId: string, credentials: ProviderCredentials): string {
		return this.vault.seal(JSON.stringify(credentials), AccountSecrets.context(ownerId, accountId));
	}

	open(account: ConnectedAccount): ProviderCredentials {
		const plain = this.vault.open(
			account.secret,
			AccountSecrets.context(account.ownerId, account.id),
		);
		return CredentialsReader.read(JSON.parse(plain))!;
	}

	private static context(ownerId: string, accountId: string): string {
		return JSON.stringify([ownerId, accountId]);
	}
}

export class AccountService {
	constructor(
		private readonly accounts: ConnectedAccountRepository,
		private readonly state: SyncStateRepository,
		private readonly secrets: AccountSecrets,
		private readonly providers: ProviderSource,
		private readonly ids: IdGenerator,
		private readonly clock: Clock,
		private readonly encryption: EncryptionGate,
	) {}

	async list(ownerId: string): Promise<ConnectedAccount[]> {
		return (await this.accounts.list(ownerId)).sort(
			(a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
		);
	}

	async connect(ownerId: string, input: AccountInput): Promise<ConnectedAccount> {
		await this.encryption.refuse(ownerId, "Cloud Sync");
		const id = input.id === undefined ? this.ids.next() : EntityId.parse(input.id);
		const existing = await this.accounts.findById(ownerId, id);
		const credentials = CredentialsReader.read(input.credentials);
		if (credentials === null) {
			throw new ValidationError("credentials are incomplete");
		}
		if (existing === null && (await this.accounts.list(ownerId)).length >= MAX_ACCOUNTS) {
			throw new ValidationError(`At most ${MAX_ACCOUNTS} accounts can be connected`);
		}
		const verified = await this.verify(credentials);
		const secret = this.secrets.seal(ownerId, id, verified);
		const account = (
			existing?.kind === verified.kind
				? existing.reauthorize(secret)
				: ConnectedAccount.create(ownerId, id, verified.kind, secret, this.clock.now())
		).direct(input);
		await this.accounts.save(account);
		return account;
	}

	async change(ownerId: string, id: string, input: AccountDirection): Promise<ConnectedAccount> {
		const account = (await this.get(ownerId, id)).direct(input);
		await this.accounts.save(account);
		return account;
	}

	async disconnect(ownerId: string, id: string): Promise<void> {
		await this.get(ownerId, id);
		await this.accounts.delete(ownerId, id);
		await this.state.forget(ownerId, id);
	}

	private async get(ownerId: string, id: string): Promise<ConnectedAccount> {
		const account = await this.accounts.findById(ownerId, id);
		if (account === null) {
			throw new NotFoundError(`Account ${id} not found`);
		}
		return account;
	}

	private async verify(credentials: ProviderCredentials): Promise<ProviderCredentials> {
		let renewed =
			credentials.kind === "todoist"
				? credentials
				: { ...credentials, tokens: { ...credentials.tokens, expiresAt: 0 } };
		try {
			await this.providers
				.create(renewed, async (next) => {
					renewed = next;
				})
				.identify();
		} catch (error) {
			if (error instanceof ProviderUnavailableError) {
				throw new UnavailableError("The provider could not be reached. Try again later.");
			}
			throw new ValidationError(
				error instanceof AuthRequiredError
					? "The provider refused these credentials. Sign in to it again."
					: "The provider refused these credentials.",
			);
		}
		return renewed;
	}
}
