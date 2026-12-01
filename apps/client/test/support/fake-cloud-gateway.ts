import type { ProviderCredentials } from "@atd/core";
import type { AccountDirection } from "../../src/accounts/account-registry";
import type { CloudAccount, CloudAccountGateway } from "../../src/cloud/cloud-account-gateway";

export class FakeCloudGateway implements CloudAccountGateway {
	accounts: CloudAccount[] = [];
	calls: string[] = [];
	failure: Error | null = null;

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

	async list(): Promise<CloudAccount[]> {
		this.guard("list");
		return [...this.accounts];
	}

	async connect(
		id: string,
		credentials: ProviderCredentials,
		direction: AccountDirection,
	): Promise<void> {
		this.guard(`connect:${id}`);
		this.accounts.push(
			FakeCloudGateway.account(id, credentials.kind, {
				receive: direction.receive,
				send: direction.send,
			}),
		);
	}

	async change(id: string, direction: Partial<AccountDirection>): Promise<void> {
		this.guard(`change:${id}:${JSON.stringify(direction)}`);
		this.accounts = this.accounts.map((account) =>
			account.id === id ? { ...account, ...direction } : account,
		);
	}

	async disconnect(id: string): Promise<void> {
		this.guard(`disconnect:${id}`);
		this.accounts = this.accounts.filter((account) => account.id !== id);
	}

	async sync(): Promise<CloudAccount[]> {
		this.guard("sync");
		return [...this.accounts];
	}

	private guard(call: string): void {
		this.calls.push(call);
		if (this.failure !== null) {
			throw this.failure;
		}
	}
}
