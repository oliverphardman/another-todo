import type {
	NewRemoteTask,
	RemoteStep,
	RemoteTask,
	RemoteTaskChanges,
	TaskRepository,
} from "../../todo-provider";
import { ListTaskId } from "../list-task-id";
import { Steps } from "../steps";
import type { GraphClient } from "./graph-client";
import { MicrosoftListRepository } from "./microsoft-list-repository";

interface GraphChecklistItem {
	readonly id: string;
	readonly displayName: string;
	readonly isChecked: boolean;
}

const APPLICATION = "Another To Do";

interface GraphLinkedResource {
	readonly applicationName?: string | null;
	readonly externalId?: string | null;
}

interface GraphTask {
	readonly id: string;
	readonly title: string;
	readonly status?: string;
	readonly importance?: string;
	readonly createdDateTime?: string;
	readonly dueDateTime?: { readonly dateTime: string } | null;
	readonly body?: { readonly content?: string } | null;
	readonly checklistItems?: readonly GraphChecklistItem[];
	readonly linkedResources?: readonly GraphLinkedResource[];
}

export class MicrosoftTaskRepository implements TaskRepository {
	constructor(
		private readonly client: GraphClient,
		private readonly lists: MicrosoftListRepository,
	) {}

	async all(): Promise<RemoteTask[]> {
		const defaultId = await this.lists.defaultId();
		const tasks: RemoteTask[] = [];
		for (const listId of await this.lists.ids()) {
			const found = await this.client.pages<GraphTask>(
				`${MicrosoftListRepository.path(listId)}/tasks?$expand=checklistItems,linkedResources`,
			);
			tasks.push(
				...found.map((task) =>
					MicrosoftTaskRepository.toTask(task, listId, listId === defaultId ? null : listId),
				),
			);
		}
		return tasks;
	}

	async create(task: NewRemoteTask): Promise<string> {
		const listId = task.listId ?? (await this.lists.defaultId());
		const created = await this.client.send<GraphTask>(
			"POST",
			`${MicrosoftListRepository.path(listId)}/tasks`,
			{ ...MicrosoftTaskRepository.toBody(task), ...MicrosoftTaskRepository.stamp(task.origin) },
		);
		const id = new ListTaskId(listId, created.id);
		await this.createSteps(id, task.steps);
		return id.toString();
	}

	async update(id: string, changes: RemoteTaskChanges): Promise<void> {
		const target = ListTaskId.parse(id);
		const body = MicrosoftTaskRepository.toBody(changes);
		if (Object.keys(body).length > 0) {
			await this.client.send("PATCH", MicrosoftTaskRepository.path(target), body);
		}
		if (changes.steps !== undefined) {
			await this.replaceSteps(target, changes.steps);
		}
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", MicrosoftTaskRepository.path(ListTaskId.parse(id)));
	}

	private async replaceSteps(id: ListTaskId, steps: readonly RemoteStep[]): Promise<void> {
		const path = `${MicrosoftTaskRepository.path(id)}/checklistItems`;
		const current = await this.client.pages<GraphChecklistItem>(path);
		if (!Steps.same(current.map(MicrosoftTaskRepository.toStep), steps)) {
			for (const item of current) {
				await this.client.send("DELETE", `${path}/${encodeURIComponent(item.id)}`);
			}
			await this.createSteps(id, steps);
		}
	}

	private async createSteps(id: ListTaskId, steps: readonly RemoteStep[]): Promise<void> {
		for (const step of steps) {
			await this.client.send("POST", `${MicrosoftTaskRepository.path(id)}/checklistItems`, {
				displayName: step.title,
				isChecked: step.completed,
			});
		}
	}

	private static path({ list, task }: ListTaskId): string {
		return `${MicrosoftListRepository.path(list)}/tasks/${encodeURIComponent(task)}`;
	}

	private static toStep(item: GraphChecklistItem): RemoteStep {
		return { title: item.displayName, completed: item.isChecked };
	}

	private static stamp(origin: string | undefined): Record<string, unknown> {
		if (origin === undefined) {
			return {};
		}
		return {
			linkedResources: [
				{ applicationName: APPLICATION, displayName: APPLICATION, externalId: origin },
			],
		};
	}

	private static origin(task: GraphTask): { origin?: string } {
		const stamped = task.linkedResources?.find(
			(resource) => resource.applicationName === APPLICATION,
		)?.externalId;
		return stamped ? { origin: stamped } : {};
	}

	private static toTask(task: GraphTask, listId: string, localListId: string | null): RemoteTask {
		return {
			id: new ListTaskId(listId, task.id).toString(),
			title: task.title,
			completed: task.status === "completed",
			importance: task.importance === "high" ? "high" : "normal",
			listId: localListId,
			dueDay: task.dueDateTime?.dateTime.slice(0, 10) ?? null,
			note: task.body?.content ?? "",
			steps: (task.checklistItems ?? []).map(MicrosoftTaskRepository.toStep),
			createdAt: task.createdDateTime ?? "",
			...MicrosoftTaskRepository.origin(task),
		};
	}

	private static toBody(changes: RemoteTaskChanges): Record<string, unknown> {
		const { title, completed, importance, note, dueDay } = changes;
		return {
			...(title !== undefined && { title }),
			...(completed !== undefined && { status: completed ? "completed" : "notStarted" }),
			...(importance !== undefined && { importance }),
			...(note !== undefined && { body: { content: note, contentType: "text" } }),
			...(dueDay !== undefined && {
				dueDateTime:
					dueDay === null ? null : { dateTime: `${dueDay}T00:00:00.0000000`, timeZone: "UTC" },
			}),
		};
	}
}
