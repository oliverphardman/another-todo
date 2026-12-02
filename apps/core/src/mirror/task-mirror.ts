import { ProviderIds } from "../provider-ids";
import type { RemoteTask, TaskContentData, TodoProvider } from "../todo-provider";
import { ContentLimits } from "./content-limits";
import type { TaskLink } from "./link-store";
import type { SyncedLists } from "./list-mirror";
import type { HubTask, MirrorHub } from "./mirror-hub";
import type { MirrorRun } from "./mirror-run";
import { TaskContent } from "./task-content";

const BLANK: Omit<TaskContentData, "title"> = {
	completed: false,
	importance: "normal",
	dueDay: null,
	note: "",
	steps: [],
};

export class TaskMirror {
	private readonly content: TaskContent;

	constructor(
		private readonly hub: MirrorHub,
		private readonly provider: TodoProvider,
	) {
		this.content = new TaskContent(provider.taskFields);
	}

	async run(synced: SyncedLists, run: MirrorRun): Promise<void> {
		const remoteTasks = await this.provider.tasks.all();
		const seen = new Set(remoteTasks.map((task) => task.id));
		const held = await this.hub.tasks();
		for (const remote of remoteTasks) {
			if (synced.has(remote.listId)) {
				await this.reconcile(remote, synced.get(remote.listId)!, held, run);
			}
		}
		await this.settleUnseen(synced, seen, run);
		if (run.direction.send) {
			await this.createRemote(synced, run);
		}
	}

	private async reconcile(
		remote: RemoteTask,
		localListId: string | null,
		tasks: readonly HubTask[],
		run: MirrorRun,
	): Promise<void> {
		const link =
			run.previous.tasks[remote.id] ?? (await this.adopt(remote, localListId, tasks, run));
		if (link === undefined) {
			if (run.direction.receive) {
				run.holdTask(remote.id, await this.import(remote, localListId, run));
			}
			return;
		}
		const local = await this.hub.task(link.local);
		if (local === undefined) {
			if (run.direction.send) {
				await this.provider.tasks.delete(remote.id);
			} else {
				run.holdTask(remote.id, link);
			}
			return;
		}
		await this.link(local, remote.id, run);
		run.holdTask(remote.id, {
			local: local.id,
			list: remote.listId,
			...(await this.merge(local, remote, link, run)),
		});
	}

	private async adopt(
		remote: RemoteTask,
		localListId: string | null,
		tasks: readonly HubTask[],
		run: MirrorRun,
	): Promise<TaskLink | undefined> {
		const { providerId } = run;
		const derived = ProviderIds.derive(providerId, "task", remote.id);
		const known = tasks.find((task) => task.links[providerId] === remote.id || task.id === derived);
		if (known !== undefined) {
			return { local: known.id, list: remote.listId, base: "", mine: "" };
		}
		const sender = tasks.find(
			(task) =>
				task.id === remote.origin &&
				!run.claimsTask(task.id) &&
				task.links[providerId] === undefined,
		);
		if (sender !== undefined) {
			return this.resumed(sender, remote);
		}
		const wanted = this.content.snapshot(remote);
		const twin = tasks.find(
			(task) =>
				task.listId === localListId &&
				!run.claimsTask(task.id) &&
				task.links[providerId] === undefined &&
				this.content.snapshot(task) === wanted,
		);
		return twin && { local: twin.id, list: remote.listId, base: wanted, mine: wanted };
	}

	private resumed(local: HubTask, remote: RemoteTask): TaskLink {
		const sent = remote.steps.length;
		const theirs = this.content.snapshot(remote);
		const unfinished =
			sent < local.steps.length &&
			this.content.snapshot({ ...local, steps: local.steps.slice(0, sent) }) === theirs;
		return { local: local.id, list: remote.listId, base: unfinished ? theirs : "", mine: "" };
	}

	private async import(
		remote: RemoteTask,
		listId: string | null,
		{ providerId }: MirrorRun,
	): Promise<TaskLink> {
		const id = ProviderIds.derive(providerId, "task", remote.id);
		const task = {
			...BLANK,
			...ContentLimits.fit(this.content.of(remote)),
			id,
			title: ContentLimits.name(remote.title),
			listId,
			links: { [providerId]: remote.id },
		};
		await this.hub.createTask(task);
		return {
			local: id,
			list: remote.listId,
			base: this.content.snapshot(remote),
			mine: await this.held(id),
			done: remote.completed,
		};
	}

	private async held(id: string): Promise<string> {
		const stored = await this.hub.task(id);
		return stored === undefined ? "" : this.content.snapshot(stored);
	}

	private async link(local: HubTask, remoteId: string, { providerId }: MirrorRun): Promise<void> {
		if (local.links[providerId] === undefined) {
			await this.hub.linkTask(local.id, { [providerId]: remoteId });
		}
	}

	private async merge(
		local: HubTask,
		remote: RemoteTask,
		link: TaskLink,
		{ direction }: MirrorRun,
	): Promise<Pick<TaskLink, "base" | "mine" | "done">> {
		const theirs = this.content.snapshot(remote);
		const mine = this.content.snapshot(local);
		if (mine === theirs) {
			return { base: theirs, mine, done: remote.completed };
		}
		if (direction.receive && theirs !== link.base) {
			await this.hub.updateTask(
				local.id,
				ContentLimits.fit(this.content.differences(remote, local)),
			);
			return { base: theirs, mine: await this.held(local.id), done: remote.completed };
		}
		if (direction.send && mine !== link.mine) {
			await this.provider.tasks.update(remote.id, this.content.differences(local, remote));
			return { base: mine, mine, done: local.completed };
		}
		return { base: link.base, mine: link.mine, done: link.done };
	}

	private async settleUnseen(
		synced: SyncedLists,
		seen: ReadonlySet<string>,
		run: MirrorRun,
	): Promise<void> {
		for (const [remoteId, link] of Object.entries(run.previous.tasks)) {
			const listSynced = synced.has(link.list);
			if (listSynced && seen.has(remoteId)) {
				continue;
			}
			const local = await this.hub.task(link.local);
			if (listSynced && this.agedOut(link, local)) {
				run.holdTask(remoteId, link);
			} else if (listSynced && run.direction.receive) {
				if (local !== undefined) {
					await this.hub.deleteTask(link.local);
				}
			} else if (listSynced ? local !== undefined : link.list !== null && link.list in run.lists) {
				run.holdTask(remoteId, link);
			}
		}
	}

	private agedOut(link: TaskLink, local: HubTask | undefined): boolean {
		return this.provider.hidesOldCompletedTasks && link.done === true && local !== undefined;
	}

	private async createRemote(synced: SyncedLists, run: MirrorRun): Promise<void> {
		const remoteLists = new Map([...synced].map(([remote, local]) => [local, remote]));
		const unsent = (await this.hub.tasks()).filter(
			(task) =>
				remoteLists.has(task.listId) &&
				!run.claimsTask(task.id) &&
				task.links[run.providerId] === undefined,
		);
		for (const local of unsent) {
			const list = remoteLists.get(local.listId)!;
			const remoteId = await this.provider.tasks.create({
				...local,
				listId: list,
				origin: local.id,
			});
			const sent = this.content.snapshot(local);
			run.holdTask(remoteId, {
				local: local.id,
				list,
				base: sent,
				mine: sent,
				done: local.completed,
			});
			await run.checkpoint();
			await this.link(local, remoteId, run);
		}
	}
}
