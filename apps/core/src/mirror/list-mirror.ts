import { ProviderIds } from "../provider-ids";
import type { RemoteList, TodoProvider } from "../todo-provider";
import { ContentLimits } from "./content-limits";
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
				run.holdList(remote.id, await this.import(remote, run));
			}
			return;
		}
		const local = await this.hub.list(link.local);
		if (local === undefined) {
			if (run.direction.send) {
				await this.provider.lists.delete(remote.id);
			} else {
				run.holdList(remote.id, link);
			}
			return;
		}
		await this.link(local, remote.id, run);
		run.holdList(remote.id, await this.mergeName(local, remote, link, run));
	}

	private async adopt(remote: RemoteList, run: MirrorRun): Promise<ListLink | undefined> {
		const { providerId } = run;
		const derived = ProviderIds.derive(providerId, "list", remote.id);
		const lists = await this.hub.lists();
		const known = lists.find((list) => list.links[providerId] === remote.id || list.id === derived);
		if (known !== undefined) {
			return { local: known.id, base: "", mine: "" };
		}
		const namesake = lists.find(
			(list) =>
				list.owned &&
				list.links[providerId] === undefined &&
				!run.claimsList(list.id) &&
				ListMirror.sameName(list.name, remote.name),
		);
		return namesake && { local: namesake.id, base: remote.name, mine: namesake.name };
	}

	private async import(remote: RemoteList, { providerId }: MirrorRun): Promise<ListLink> {
		const id = ProviderIds.derive(providerId, "list", remote.id);
		const name = ContentLimits.name(remote.name);
		await this.hub.createList({ id, name, links: { [providerId]: remote.id } });
		return { local: id, base: remote.name, mine: name };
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
		const agreed = { local: local.id, base: remote.name, mine: local.name };
		if (local.name === remote.name) {
			return agreed;
		}
		if (direction.receive && remote.name !== link.base) {
			const name = ContentLimits.name(remote.name);
			await this.hub.renameList(local.id, name);
			return { ...agreed, mine: name };
		}
		if (direction.send && local.name !== link.mine) {
			await this.provider.lists.rename(remote.id, local.name);
			return { ...agreed, base: local.name };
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
				run.holdList(remoteId, link);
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
			run.holdList(remoteId, { local: local.id, base: local.name, mine: local.name });
			await run.checkpoint();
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
