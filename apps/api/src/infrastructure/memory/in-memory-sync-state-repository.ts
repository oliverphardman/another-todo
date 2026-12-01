import type { AccountLinks, SyncStateRepository } from "../../domain/sync-state-repository";

export class InMemorySyncStateRepository implements SyncStateRepository {
	private readonly links = new Map<string, AccountLinks>();
	private readonly leases = new Map<string, number>();

	async load(ownerId: string, accountId: string): Promise<AccountLinks | null> {
		return this.links.get(InMemorySyncStateRepository.key(ownerId, accountId)) ?? null;
	}

	async save(ownerId: string, accountId: string, links: AccountLinks): Promise<void> {
		this.links.set(InMemorySyncStateRepository.key(ownerId, accountId), links);
	}

	async forget(ownerId: string, accountId: string): Promise<void> {
		this.links.delete(InMemorySyncStateRepository.key(ownerId, accountId));
	}

	async lease(ownerId: string, now: Date, until: Date): Promise<boolean> {
		if ((this.leases.get(ownerId) ?? 0) > now.getTime()) {
			return false;
		}
		this.leases.set(ownerId, until.getTime());
		return true;
	}

	async release(ownerId: string): Promise<void> {
		this.leases.delete(ownerId);
	}

	private static key(ownerId: string, accountId: string): string {
		return JSON.stringify([ownerId, accountId]);
	}
}
