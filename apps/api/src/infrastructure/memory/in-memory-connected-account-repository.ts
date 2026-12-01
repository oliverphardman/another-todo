import type { ConnectedAccount } from "../../domain/connected-account";
import type { ConnectedAccountRepository } from "../../domain/connected-account-repository";
import { InMemoryRepository } from "./in-memory-repository";

export class InMemoryConnectedAccountRepository
	extends InMemoryRepository<ConnectedAccount>
	implements ConnectedAccountRepository
{
	async owners(): Promise<string[]> {
		return [...new Set(this.all().map((account) => account.ownerId))].sort();
	}
}
