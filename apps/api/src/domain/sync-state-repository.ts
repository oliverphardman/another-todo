import type { Links } from "@atd/core";

export interface AccountLinks {
	readonly providerId: string;
	readonly links: Links;
}

export interface SyncStateRepository {
	load(ownerId: string, accountId: string): Promise<AccountLinks | null>;
	save(ownerId: string, accountId: string, links: AccountLinks): Promise<void>;
	forget(ownerId: string, accountId: string): Promise<void>;
	lease(ownerId: string, now: Date, until: Date): Promise<boolean>;
	release(ownerId: string): Promise<void>;
}
