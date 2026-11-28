import { ProviderIds } from "../provider-ids";
import type { RemoteList, TodoProvider } from "../todo-provider";
import type { ListLink } from "./link-store";
import type { HubList, MirrorHub } from "./mirror-hub";
import type { MirrorRun } from "./mirror-run";

export type SyncedLists = ReadonlyMap<string | null, string | null>;

export class ListMirror {
	constructor(
		private readonly hub: MirrorHub,
		private readonly provider: TodoProvider,
	) {}

	async run(run: MirrorRun): Promise<SyncedLists> {
		const remoteLists = await this.provider.lists.all();
		for (const remote of remoteLists) {
			await this.reconcile(remote, run);
		}
		const present = new Set(remoteLists.map((list) => list.id));
		await this.settleMissing(present, run);
		if (run.direction.send) {
			for (const created of await this.createRemote(run)) {
				present.add(created);
			}
		}
		return this.synced(present, run);
	}

	private async reconcile(remote: RemoteList, run: MirrorRun): Promise<void> {
		const link = run.previous.lists[remote.id] ?? (await this.adopt(remote, run));
		if (link === undefined) {
			if (run.direction.receive) {
				run.lists[remote.id] = { local: await this.import(remote, run), base: remote.name };
			}
			return;
		}
		const local = await this.hub.list(link.local);
		if (local === undefined) {
			if (run.direction.send) {
				await this.provider.lists.delete(remote.id);
			} else {
				run.lists[remote.id] = link;
			}
			return;
		}
		await this.link(local, remote.id, run);
		run.lists[remote.id] = await this.mergeName(local, remote, link, run);
	}

	private async adopt(remote: RemoteList, run: MirrorRun): Promise<ListLink | undefined> {
		const { providerId } = run;
		const derived = ProviderIds.derive(providerId, "list", remote.id);
		const lists = await this.hub.lists();
		const known = lists.find((list) => list.links[providerId] === remote.id || list.id === derived);
		if (known !== undefined) {
			return { local: known.id, base: "" };
		}
		const namesake = lists.find(
			(list) =>
				list.owned &&
				list.links[providerId] === undefined &&
				!run.claimsList(list.id) &&
				ListMirror.sameName(list.name, remote.name),
		);
		return namesake && { local: namesake.id, base: remote.name };
	}

	private async import(remote: RemoteList, { providerId }: MirrorRun): Promise<string> {
		const id = ProviderIds.derive(providerId, "list", remote.id);
		await this.hub.createList({ id, name: remote.name, links: { [providerId]: remote.id } });
		return id;
	}

	private async link(local: HubList, remoteId: string, { providerId }: MirrorRun): Promise<void> {
		if (local.links[providerId] === undefined) {
			await this.hub.linkList(local.id, { [providerId]: remoteId });
		}
	}

	private async mergeName(
		local: HubList,
		remote: RemoteList,
		link: ListLink,
		{ direction }: MirrorRun,
	): Promise<ListLink> {
		if (local.name === remote.name) {
			return { local: local.id, base: remote.name };
		}
		if (direction.receive && remote.name !== link.base) {
			await this.hub.renameList(local.id, remote.name);
			return { local: local.id, base: remote.name };
		}
		if (direction.send && local.name !== link.base) {
			await this.provider.lists.rename(remote.id, local.name);
			return { local: local.id, base: local.name };
		}
		return link;
	}

	private async settleMissing(present: ReadonlySet<string>, run: MirrorRun): Promise<void> {
		for (const [remoteId, link] of Object.entries(run.previous.lists)) {
			if (present.has(remoteId)) {
				continue;
			}
			if (run.direction.receive) {
				await this.hub.deleteList(link.local);
			} else if ((await this.hub.list(link.local)) !== undefined) {
				run.lists[remoteId] = link;
			}
		}
	}

	private async createRemote(run: MirrorRun): Promise<string[]> {
		const unsent = (await this.hub.lists()).filter(
			(list) => list.owned && !run.claimsList(list.id) && list.links[run.providerId] === undefined,
		);
		const created: string[] = [];
		for (const local of unsent) {
			const remoteId = await this.provider.lists.create(local.name);
			run.lists[remoteId] = { local: local.id, base: local.name };
			await this.link(local, remoteId, run);
			created.push(remoteId);
		}
		return created;
	}

	private async synced(present: ReadonlySet<string>, run: MirrorRun): Promise<SyncedLists> {
		const synced = new Map<string | null, string | null>([[null, null]]);
		for (const [remoteId, link] of Object.entries(run.lists)) {
			if (present.has(remoteId) && (await this.hub.list(link.local)) !== undefined) {
				synced.set(remoteId, link.local);
			}
		}
		return synced;
	}

	private static sameName(first: string, second: string): boolean {
		return first.trim().toLocaleLowerCase() === second.trim().toLocaleLowerCase();
	}
}
