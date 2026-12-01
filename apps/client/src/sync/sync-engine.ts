import {
	AuthRequiredError,
	BOTH_WAYS,
	ProviderRejectedError,
	ProviderUnavailableError,
	type SyncDirection,
} from "@atd/core";
import { EncryptionLockedError } from "../encryption/encryption-errors";
import type { CompleteTodoProvider } from "../providers/todo-provider";
import type { LocalDatabase } from "../storage/local-database";
import type { Operation } from "./operation";
import { Outbox } from "./outbox";

export type SyncOutcome = "synced" | "offline" | "unauthorized" | "locked";

export interface SyncReport {
	readonly outcome: SyncOutcome;
	readonly rejected: number;
}

export interface Synchronizer {
	sync(): Promise<SyncReport>;
}

export class SyncEngine implements Synchronizer {
	private running: Promise<SyncReport> | null = null;
	private rerun = false;

	constructor(
		private readonly database: LocalDatabase,
		private readonly provider: CompleteTodoProvider,
		private readonly direction: () => SyncDirection = () => BOTH_WAYS,
	) {}

	sync(): Promise<SyncReport> {
		if (this.running !== null) {
			this.rerun = true;
			return this.running;
		}
		this.running = this.run().finally(() => {
			this.running = null;
		});
		return this.running;
	}

	private async run(): Promise<SyncReport> {
		let rejected = 0;
		let report: SyncReport;
		do {
			this.rerun = false;
			report = await this.runOnce();
			rejected += report.rejected;
		} while (this.rerun && report.outcome === "synced");
		return { outcome: report.outcome, rejected };
	}

	private async runOnce(): Promise<SyncReport> {
		const counter = { rejected: 0 };
		try {
			await this.releaseStaleClaims();
			await this.provider.prepare?.();
			const { receive, send } = this.direction();
			if (send) {
				await this.push(counter);
			}
			if (receive) {
				await this.pull();
			}
			return { outcome: "synced", rejected: counter.rejected };
		} catch (error) {
			return { outcome: SyncEngine.outcomeOf(error), rejected: counter.rejected };
		}
	}

	private static outcomeOf(error: unknown): SyncOutcome {
		if (error instanceof EncryptionLockedError) {
			return "locked";
		}
		if (error instanceof AuthRequiredError) {
			return "unauthorized";
		}
		if (error instanceof ProviderUnavailableError || error instanceof ProviderRejectedError) {
			return "offline";
		}
		throw error;
	}

	private async releaseStaleClaims(): Promise<void> {
		if (this.database.get().outbox.some((operation) => operation.sending)) {
			await this.database.apply((snapshot) => ({
				...snapshot,
				outbox: new Outbox(snapshot.outbox).clearSending().operations,
			}));
		}
	}

	private async push(counter: { rejected: number }): Promise<void> {
		for (;;) {
			const operation = this.database.get().outbox[0];
			if (operation === undefined) {
				return;
			}
			await this.database.apply((snapshot) => ({
				...snapshot,
				outbox: new Outbox(snapshot.outbox).markSending(operation.opId).operations,
			}));
			try {
				await this.dispatch(operation);
			} catch (error) {
				if (!(error instanceof ProviderRejectedError)) {
					throw error;
				}
				counter.rejected += 1;
			}
			await this.database.apply((snapshot) => ({
				...snapshot,
				outbox: new Outbox(snapshot.outbox).remove(operation.opId).operations,
			}));
		}
	}

	private dispatch(operation: Operation): Promise<unknown> {
		switch (operation.kind) {
			case "putSettings":
				return this.provider.viewSettings.put(operation.settings);
			case "createList":
				return this.provider.lists.create(operation.list);
			case "renameList":
				return this.provider.lists.rename(operation.listId, operation.name);
			case "createGroup":
				return this.provider.groups.create(operation.group);
			case "renameGroup":
				return this.provider.groups.rename(operation.groupId, operation.name);
			case "deleteGroup":
				return this.provider.groups.delete(operation.groupId);
			case "setListGroup":
				return this.provider.lists.setGroup(operation.listId, operation.groupId);
			case "moveList":
				return this.provider.lists.move(operation.listId, operation.position);
			case "linkList":
				return this.provider.lists.link(operation.listId, operation.providers);
			case "deleteList":
				return this.provider.lists.delete(operation.listId);
			case "createTask":
				return this.provider.tasks.create(operation.task);
			case "updateTask":
				return this.provider.tasks.update(operation.taskId, operation.changes);
			case "deleteTask":
				return this.provider.tasks.delete(operation.taskId);
		}
	}

	private async pull(): Promise<void> {
		const [lists, groups, tasks, settings] = await Promise.all([
			this.provider.lists.all(),
			this.provider.groups.all(),
			this.provider.tasks.all(),
			this.provider.viewSettings.all(),
		]);
		await this.database.apply((snapshot) => {
			const outbox = new Outbox(snapshot.outbox);
			const pendingTasks = outbox.pendingTaskIds();
			const pendingLists = outbox.pendingListIds();
			const pendingGroups = outbox.pendingGroupIds();
			const pendingSettings = outbox.pendingSettingsIds();
			return {
				...snapshot,
				lists: [
					...lists.filter((list) => !pendingLists.has(list.id)),
					...snapshot.lists.filter((list) => pendingLists.has(list.id)),
				],
				groups: [
					...groups.filter((group) => !pendingGroups.has(group.id)),
					...snapshot.groups.filter((group) => pendingGroups.has(group.id)),
				],
				settings: [
					...settings.filter((entry) => !pendingSettings.has(entry.id)),
					...snapshot.settings.filter((entry) => pendingSettings.has(entry.id)),
				],
				tasks: [
					...tasks.filter((task) => !pendingTasks.has(task.id)),
					...snapshot.tasks.filter((task) => pendingTasks.has(task.id)),
				],
			};
		});
	}
}
