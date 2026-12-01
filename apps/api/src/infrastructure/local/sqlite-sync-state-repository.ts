import type { DatabaseSync } from "node:sqlite";
import type { AccountLinks, SyncStateRepository } from "../../domain/sync-state-repository";

export class SqliteSyncStateRepository implements SyncStateRepository {
	constructor(private readonly connection: DatabaseSync) {}

	async load(ownerId: string, accountId: string): Promise<AccountLinks | null> {
		const row = this.connection
			.prepare("SELECT record FROM sync_links WHERE owner_id = ? AND id = ?")
			.get(ownerId, accountId) as { record: string } | undefined;
		return row === undefined ? null : (JSON.parse(row.record) as AccountLinks);
	}

	async save(ownerId: string, accountId: string, links: AccountLinks): Promise<void> {
		this.connection
			.prepare(
				"INSERT INTO sync_links (owner_id, id, record) VALUES (?, ?, ?) ON CONFLICT (owner_id, id) DO UPDATE SET record = excluded.record",
			)
			.run(ownerId, accountId, JSON.stringify(links));
	}

	async forget(ownerId: string, accountId: string): Promise<void> {
		this.connection
			.prepare("DELETE FROM sync_links WHERE owner_id = ? AND id = ?")
			.run(ownerId, accountId);
	}

	async lease(ownerId: string, now: Date, until: Date): Promise<boolean> {
		const result = this.connection
			.prepare(
				"INSERT INTO sync_leases (owner_id, expires_at) VALUES (?, ?) ON CONFLICT (owner_id) DO UPDATE SET expires_at = excluded.expires_at WHERE sync_leases.expires_at <= ?",
			)
			.run(ownerId, until.getTime(), now.getTime());
		return Number(result.changes) === 1;
	}

	async release(ownerId: string): Promise<void> {
		this.connection.prepare("DELETE FROM sync_leases WHERE owner_id = ?").run(ownerId);
	}
}
