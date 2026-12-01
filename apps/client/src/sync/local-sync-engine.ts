import type { LocalDatabase } from "../storage/local-database";
import type { SyncReport, Synchronizer } from "./sync-engine";

export class LocalSyncEngine implements Synchronizer {
	constructor(private readonly database: LocalDatabase) {}

	async sync(): Promise<SyncReport> {
		if (this.database.get().outbox.length > 0) {
			await this.database.apply((snapshot) => ({ ...snapshot, outbox: [] }));
		}
		return { outcome: "synced", rejected: 0 };
	}
}
