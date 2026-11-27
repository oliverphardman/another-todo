import type { Clock, IdGenerator } from "../domain/ports";
import { Task, type TaskData } from "../domain/task";
import type { TodoList, TodoListData } from "../domain/todo-list";
import { ProviderIds } from "../providers/provider-ids";
import type { TodoProvider } from "../providers/todo-provider";
import type { TodoStore } from "../state/todo-store";
import type { LinkLedger, Links, ListLink, TaskLink } from "./link-ledger";
import { TaskContent } from "./task-content";

export interface SyncDirection {
	readonly receive: boolean;
	readonly send: boolean;
}

const BOTH_WAYS: SyncDirection = { receive: true, send: true };

interface MirrorRun {
	readonly providerId: string;
	readonly direction: SyncDirection;
	readonly previous: Links;
	readonly lists: Record<string, ListLink>;
	readonly tasks: Record<string, TaskLink>;
}

type SyncedLists = ReadonlyMap<string | null, string | null>;

export class ProviderMirror {
	private readonly content: TaskContent;

	constructor(
		private readonly store: TodoStore,
		private readonly provider: TodoProvider,
		private readonly ledger: LinkLedger,
		private readonly ids: IdGenerator,
		private readonly clock: Clock,
	) {
		this.content = new TaskContent(provider.taskFields, ids);
	}

	async run(direction: SyncDirection = BOTH_WAYS): Promise<void> {
		const providerId = await this.provider.identify();
		const run: MirrorRun = {
			providerId,
			direction,
			previous: await this.ledger.load(providerId),
			lists: {},
			tasks: {},
		};
		const remoteLists = await this.provider.lists.all();
		for (const remote of remoteLists) {
			await this.reconcileList(remote, run);
		}
		const present = new Set(remoteLists.map((list) => list.id));
		this.settleMissingLists(present, run);
		if (direction.send) {
			for (const created of await this.createRemoteLists(run)) {
				present.add(created);
			}
		}
		await this.reconcileTasks(this.syncedLists(present, run), run);
		await this.ledger.save(providerId, { lists: run.lists, tasks: run.tasks });
	}

	forget(): Promise<void> {
		return this.ledger.clear();
	}

	private async reconcileList(remote: TodoListData, run: MirrorRun): Promise<void> {
		const link = run.previous.lists[remote.id] ?? this.adoptList(remote.id, run);
		if (link === undefined) {
			if (run.direction.receive) {
				run.lists[remote.id] = { local: this.importList(remote, run), base: remote.name };
			}
			return;
		}
		const local = this.list(link.local);
		if (local === undefined) {
			if (run.direction.send) {
				await this.provider.lists.delete(remote.id);
			} else {
				run.lists[remote.id] = link;
			}
			return;
		}
		this.linkList(local, remote.id, run);
		run.lists[remote.id] = await this.mergeName(local, remote, link, run);
	}

	private adoptList(remoteId: string, { providerId }: MirrorRun): ListLink | undefined {
		const derived = ProviderIds.derive(providerId, "list", remoteId);
		const local = this.store
			.get()
			.lists.find((list) => list.providers[providerId] === remoteId || list.id === derived);
		return local && { local: local.id, base: "" };
	}

	private importList(remote: TodoListData, { providerId }: MirrorRun): string {
		return this.store.importList(ProviderIds.derive(providerId, "list", remote.id), remote.name, {
			[providerId]: remote.id,
		});
	}

	private linkList(local: TodoList, remoteId: string, { providerId }: MirrorRun): void {
		if (local.providers[providerId] === undefined) {
			this.store.linkList(local.id, { [providerId]: remoteId });
		}
	}

	private async mergeName(
		local: TodoList,
		remote: TodoListData,
		link: ListLink,
		{ direction }: MirrorRun,
	): Promise<ListLink> {
		if (local.name === remote.name) {
			return { local: local.id, base: remote.name };
		}
		if (direction.receive && remote.name !== link.base) {
			this.store.renameList(local.id, remote.name);
			return { local: local.id, base: remote.name };
		}
		if (direction.send && local.name !== link.base) {
			await this.provider.lists.rename(remote.id, local.name);
			return { local: local.id, base: local.name };
		}
		return link;
	}

	private settleMissingLists(present: ReadonlySet<string>, run: MirrorRun): void {
		for (const [remoteId, link] of Object.entries(run.previous.lists)) {
			if (present.has(remoteId)) {
				continue;
			}
			if (run.direction.receive) {
				this.store.deleteList(link.local);
			} else if (this.list(link.local) !== undefined) {
				run.lists[remoteId] = link;
			}
		}
	}

	private async createRemoteLists(run: MirrorRun): Promise<string[]> {
		const claimed = new Set(
			[...Object.values(run.lists), ...Object.values(run.previous.lists)].map((link) => link.local),
		);
		const unsent = this.store
			.get()
			.lists.filter(
				(list) =>
					list.owned && !claimed.has(list.id) && list.providers[run.providerId] === undefined,
			);
		const created: string[] = [];
		for (const local of unsent) {
			const remoteId = await this.provider.lists.create(local.data);
			run.lists[remoteId] = { local: local.id, base: local.name };
			this.linkList(local, remoteId, run);
			created.push(remoteId);
		}
		return created;
	}

	private syncedLists(present: ReadonlySet<string>, run: MirrorRun): SyncedLists {
		const synced = new Map<string | null, string | null>([[null, null]]);
		for (const [remoteId, link] of Object.entries(run.lists)) {
			if (present.has(remoteId) && this.list(link.local) !== undefined) {
				synced.set(remoteId, link.local);
			}
		}
		return synced;
	}

	private async reconcileTasks(synced: SyncedLists, run: MirrorRun): Promise<void> {
		const remoteTasks = await this.provider.tasks.all();
		for (const remote of remoteTasks) {
			if (synced.has(remote.listId)) {
				await this.reconcileTask(remote, synced.get(remote.listId)!, run);
			}
		}
		this.settleUnseenTasks(synced, new Set(remoteTasks.map((task) => task.id)), run);
		if (run.direction.send) {
			await this.createRemoteTasks(synced, run);
		}
	}

	private async reconcileTask(
		remote: TaskData,
		localListId: string | null,
		run: MirrorRun,
	): Promise<void> {
		const incoming = new Task(remote);
		const link = run.previous.tasks[remote.id] ?? this.adoptTask(remote, run);
		if (link === undefined) {
			if (run.direction.receive) {
				run.tasks[remote.id] = {
					local: this.importTask(incoming, localListId, run),
					list: remote.listId,
					base: this.content.snapshot(incoming),
				};
			}
			return;
		}
		const local = this.task(link.local);
		if (local === undefined) {
			if (run.direction.send) {
				await this.provider.tasks.delete(remote.id);
			} else {
				run.tasks[remote.id] = link;
			}
			return;
		}
		this.linkTask(local, remote.id, run);
		run.tasks[remote.id] = {
			local: local.id,
			list: remote.listId,
			base: await this.mergeTask(local, incoming, link.base, run),
		};
	}

	private adoptTask(remote: TaskData, { providerId }: MirrorRun): TaskLink | undefined {
		const derived = ProviderIds.derive(providerId, "task", remote.id);
		const local = this.store
			.get()
			.tasks.find((task) => task.providers[providerId] === remote.id || task.id === derived);
		return local && { local: local.id, list: remote.listId, base: "" };
	}

	private importTask(incoming: Task, listId: string | null, { providerId }: MirrorRun): string {
		const blank = Task.create(
			ProviderIds.derive(providerId, "task", incoming.id),
			incoming.title,
			this.clock.now().toISOString(),
			listId,
		);
		return this.store.importTask(
			blank.with({
				...this.content.incoming(incoming, blank),
				providers: { [providerId]: incoming.id },
			}),
		);
	}

	private linkTask(local: Task, remoteId: string, { providerId }: MirrorRun): void {
		if (local.providers[providerId] === undefined) {
			this.store.linkTask(local.id, { [providerId]: remoteId });
		}
	}

	private async mergeTask(
		local: Task,
		incoming: Task,
		base: string,
		{ direction }: MirrorRun,
	): Promise<string> {
		const theirs = this.content.snapshot(incoming);
		const mine = this.content.snapshot(local);
		if (mine === theirs) {
			return theirs;
		}
		if (direction.receive && theirs !== base) {
			this.store.updateTask(local.id, this.content.incoming(incoming, local));
			return theirs;
		}
		if (direction.send && mine !== base) {
			await this.provider.tasks.update(incoming.id, this.content.of(local));
			return mine;
		}
		return base;
	}

	private settleUnseenTasks(synced: SyncedLists, seen: ReadonlySet<string>, run: MirrorRun): void {
		for (const [remoteId, link] of Object.entries(run.previous.tasks)) {
			const listSynced = synced.has(link.list);
			if (listSynced && seen.has(remoteId)) {
				continue;
			}
			const exists = this.task(link.local) !== undefined;
			if (listSynced && run.direction.receive) {
				if (exists) {
					this.store.deleteTask(link.local);
				}
			} else if (listSynced ? exists : link.list !== null && link.list in run.lists) {
				run.tasks[remoteId] = link;
			}
		}
	}

	private async createRemoteTasks(synced: SyncedLists, run: MirrorRun): Promise<void> {
		const remoteLists = new Map([...synced].map(([remote, local]) => [local, remote]));
		const claimed = new Set(
			[...Object.values(run.tasks), ...Object.values(run.previous.tasks)].map((link) => link.local),
		);
		const unsent = this.store
			.get()
			.tasks.filter(
				(task) =>
					remoteLists.has(task.listId) &&
					!claimed.has(task.id) &&
					task.providers[run.providerId] === undefined,
			);
		for (const local of unsent) {
			const list = remoteLists.get(local.listId)!;
			const remoteId = await this.provider.tasks.create({ ...local.data, listId: list });
			run.tasks[remoteId] = { local: local.id, list, base: this.content.snapshot(local) };
			this.linkTask(local, remoteId, run);
		}
	}

	private list(id: string): TodoList | undefined {
		return this.store.get().lists.find((list) => list.id === id);
	}

	private task(id: string): Task | undefined {
		return this.store.get().tasks.find((task) => task.id === id);
	}
}
