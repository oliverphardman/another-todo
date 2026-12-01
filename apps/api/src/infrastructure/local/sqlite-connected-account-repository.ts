import type { DatabaseSync } from "node:sqlite";
import { ConnectedAccount } from "../../domain/connected-account";
import type { ConnectedAccountRepository } from "../../domain/connected-account-repository";
import { SqliteRepository } from "./sqlite-repository";

export class SqliteConnectedAccountRepository
	extends SqliteRepository<ConnectedAccount, ReturnType<ConnectedAccount["toRecord"]>>
	implements ConnectedAccountRepository
{
	constructor(private readonly database: DatabaseSync) {
		super(database, "accounts", {
			toRecord: (account) => account.toRecord(),
			restore: ConnectedAccount.restore,
		});
	}

	async owners(): Promise<string[]> {
		const rows = this.database
			.prepare("SELECT DISTINCT owner_id AS owner FROM accounts ORDER BY owner_id")
			.all() as { owner: string }[];
		return rows.map((row) => row.owner);
	}
}
