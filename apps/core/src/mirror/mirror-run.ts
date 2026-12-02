import type { Links, ListLink, TaskLink } from "./link-store";

export interface SyncDirection {
	readonly receive: boolean;
	readonly send: boolean;
}

export const BOTH_WAYS: SyncDirection = { receive: true, send: true };

export class MirrorRun {
	readonly lists: Record<string, ListLink> = {};
	readonly tasks: Record<string, TaskLink> = {};

	private readonly claimedLists: Set<string>;
	private readonly claimedTasks: Set<string>;

	constructor(
		readonly providerId: string,
		readonly direction: SyncDirection,
		readonly previous: Links,
		private readonly save: (links: Links) => Promise<void>,
	) {
		this.claimedLists = MirrorRun.locals(previous.lists);
		this.claimedTasks = MirrorRun.locals(previous.tasks);
	}

	holdList(remoteId: string, link: ListLink): void {
		this.lists[remoteId] = link;
		this.claimedLists.add(link.local);
	}

	holdTask(remoteId: string, link: TaskLink): void {
		this.tasks[remoteId] = link;
		this.claimedTasks.add(link.local);
	}

	claimsList(localId: string): boolean {
		return this.claimedLists.has(localId);
	}

	claimsTask(localId: string): boolean {
		return this.claimedTasks.has(localId);
	}

	checkpoint(): Promise<void> {
		return this.save({
			lists: { ...this.previous.lists, ...this.lists },
			tasks: { ...this.previous.tasks, ...this.tasks },
		});
	}

	private static locals(links: Readonly<Record<string, ListLink>>): Set<string> {
		return new Set(Object.values(links).map((link) => link.local));
	}
}
