import type { Links, ListLink, TaskLink } from "./link-store";

export interface SyncDirection {
	readonly receive: boolean;
	readonly send: boolean;
}

export const BOTH_WAYS: SyncDirection = { receive: true, send: true };

export class MirrorRun {
	readonly lists: Record<string, ListLink> = {};
	readonly tasks: Record<string, TaskLink> = {};

	constructor(
		readonly providerId: string,
		readonly direction: SyncDirection,
		readonly previous: Links,
	) {}

	claimsList(localId: string): boolean {
		return MirrorRun.claims(localId, this.lists, this.previous.lists);
	}

	claimsTask(localId: string): boolean {
		return MirrorRun.claims(localId, this.tasks, this.previous.tasks);
	}

	private static claims(
		localId: string,
		...links: readonly Readonly<Record<string, ListLink>>[]
	): boolean {
		return links.some((group) => Object.values(group).some((link) => link.local === localId));
	}
}
