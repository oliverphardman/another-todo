import {
	AuthRequiredError,
	CredentialsReader,
	ProviderSignIn,
	ProviderUnavailableError,
	type Clock,
	type IdGenerator,
	type ProviderCredentials,
	type ProviderKind,
	type ProviderSource,
	type SignedIn,
} from "@atd/core";
import { ConnectedAccount, type AccountDirection } from "../domain/connected-account";
import type { ConnectedAccountRepository } from "../domain/connected-account-repository";
import { EntityId } from "../domain/entity-id";
import { NotFoundError, UnavailableError, ValidationError } from "../domain/errors";
import type { SyncStateRepository } from "../domain/sync-state-repository";
import type { AccountAuthorization, AuthorizationGrant } from "./account-authorization";
import { ConfiguredUsers, type AccountRoster, type ExpectedAccount } from "./configured-users";
import type { CredentialVault } from "./credential-vault";

export interface AccountInput extends AccountDirection {
	readonly id?: unknown;
	readonly credentials?: unknown;
	readonly authorization?: AuthorizationGrant;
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
		private readonly authorization: AccountAuthorization,
		private readonly accounts: ConnectedAccountRepository,
		private readonly state: SyncStateRepository,
		private readonly secrets: AccountSecrets,
		private readonly providers: ProviderSource,
		private readonly ids: IdGenerator,
		private readonly clock: Clock,
		private readonly roster: AccountRoster = new ConfiguredUsers(),
	) {}

	async list(ownerId: string): Promise<ConnectedAccount[]> {
		return (await this.accounts.list(ownerId)).sort(
			(a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
		);
	}

	expected(ownerId: string, connected: readonly ConnectedAccount[]): ExpectedAccount[] {
		return this.roster
			.expectedFor(ownerId)
			.filter(
				({ kind, upn }) =>
					!connected.some(
						(account) => account.kind === kind && account.upn?.toLowerCase() === upn.toLowerCase(),
					),
			);
	}

	async connect(ownerId: string, input: AccountInput): Promise<ConnectedAccount> {
		const requested = input.id === undefined ? undefined : EntityId.parse(input.id);
		const submitted = await this.submitted(input);
		const signedIn = await this.verify(submitted.credentials);
		const { providerId, credentials: verified } = signedIn;
		const upn = signedIn.upn ?? submitted.upn ?? undefined;
		const connected = await this.accounts.list(ownerId);
		const existing = AccountService.reconnecting(connected, requested, verified.kind, providerId);
		if (existing === undefined && connected.length >= MAX_ACCOUNTS) {
			throw new ValidationError(`At most ${MAX_ACCOUNTS} accounts can be connected`);
		}
		const id = existing?.id ?? requested ?? this.ids.next();
		const secret = this.secrets.seal(ownerId, id, verified);
		const account = (
			existing?.reauthorize(secret, providerId, upn) ??
			ConnectedAccount.create(ownerId, id, verified.kind, secret, this.clock.now(), providerId, upn)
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

	private async submitted({
		credentials,
		authorization,
	}: AccountInput): Promise<{ credentials: ProviderCredentials; upn?: string | null }> {
		if ((credentials === undefined) === (authorization === undefined)) {
			throw new ValidationError("Send either credentials or an authorization");
		}
		if (authorization !== undefined) {
			return this.authorization.redeem(authorization);
		}
		const read = CredentialsReader.read(credentials);
		if (read === null) {
			throw new ValidationError("credentials are incomplete");
		}
		if (read.kind === "todoist") {
			return { credentials: read };
		}
		const { registered: _registered, ...unregistered } = read;
		return { credentials: unregistered };
	}

	private async verify(credentials: ProviderCredentials): Promise<SignedIn> {
		const expired =
			credentials.kind === "todoist"
				? credentials
				: { ...credentials, tokens: { ...credentials.tokens, expiresAt: 0 } };
		try {
			return await ProviderSignIn.verify(this.providers, expired);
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
	}

	private static reconnecting(
		connected: readonly ConnectedAccount[],
		requested: string | undefined,
		kind: ProviderKind,
		providerId: string,
	): ConnectedAccount | undefined {
		const named = connected.find((account) => account.id === requested);
		const same = connected.find(
			(account) => account.kind === kind && account.providerId === providerId,
		);
		if (named?.kind !== kind) {
			return same;
		}
		if (same !== undefined && same.id !== named.id) {
			throw new ValidationError("This account is already connected");
		}
		if (named.providerId !== null && named.providerId !== providerId) {
			throw new ValidationError("Sign in to the same account to reconnect it");
		}
		return named;
	}
}
