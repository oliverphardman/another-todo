import type { SyncDirection } from "@atd/core";
import type { ProviderCredentials } from "@atd/core";
import type { ServerAuthorization } from "../../src/accounts/server-sign-in";
import type {
	CloudAccount,
	CloudAccountGateway,
	CloudListing,
	ExpectedAccount,
} from "../../src/cloud/cloud-account-gateway";

export class FakeCloudGateway implements CloudAccountGateway {
	accounts: CloudAccount[] = [];
	expected: ExpectedAccount[] = [];
	calls: string[] = [];
	failure: Error | null = null;
	identity: string | undefined;

	static account(
		id: string,
		kind: CloudAccount["kind"],
		changes: Partial<CloudAccount> = {},
	): CloudAccount {
		return {
			id,
			kind,
			receive: true,
			send: true,
			status: "idle",
			lastSyncedAt: null,
			createdAt: "2026-01-01T00:00:00Z",
			...changes,
		};
	}

	async list(): Promise<CloudListing> {
		this.guard("list");
		return { accounts: [...this.accounts], expected: [...this.expected] };
	}

	async connect(
		id: string,
		credentials: ProviderCredentials,
		direction: SyncDirection,
	): Promise<void> {
		this.guard(`connect:${id}`);
		const connected = FakeCloudGateway.account(id, credentials.kind, {
			receive: direction.receive,
			send: direction.send,
		});
		this.accounts = [...this.accounts.filter((account) => account.id !== id), connected];
	}

	async authorize(
		id: string,
		authorization: ServerAuthorization,
		direction: SyncDirection,
	): Promise<CloudAccount> {
		this.guard(`authorize:${id}:${authorization.kind}:${authorization.code}`);
		const connected = FakeCloudGateway.account(id, authorization.kind, {
			receive: direction.receive,
			send: direction.send,
			providerId: this.identity,
		});
		this.accounts = [...this.accounts.filter((account) => account.id !== id), connected];
		return connected;
	}

	async change(id: string, direction: Partial<SyncDirection>): Promise<void> {
		this.guard(`change:${id}:${JSON.stringify(direction)}`);
		this.accounts = this.accounts.map((account) =>
			account.id === id ? { ...account, ...direction } : account,
		);
	}

	async disconnect(id: string): Promise<void> {
		this.guard(`disconnect:${id}`);
		this.accounts = this.accounts.filter((account) => account.id !== id);
	}

	async sync(): Promise<CloudListing> {
		this.guard("sync");
		return { accounts: [...this.accounts], expected: [...this.expected] };
	}

	private guard(call: string): void {
		this.calls.push(call);
		if (this.failure !== null) {
			throw this.failure;
		}
	}
}
