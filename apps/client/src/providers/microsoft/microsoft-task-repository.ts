import { DueDay } from "../../domain/due-day";
import type { TaskChanges, TaskData } from "../../domain/task";
import type { TaskStepData } from "../../domain/task-step";
import type { TaskRepository } from "../todo-provider";
import type { GraphClient } from "./graph-client";
import { MicrosoftListRepository } from "./microsoft-list-repository";
import { MicrosoftTaskId } from "./microsoft-task-id";

interface GraphChecklistItem {
	readonly id: string;
	readonly displayName: string;
	readonly isChecked: boolean;
}

interface GraphTask {
	readonly id: string;
	readonly title: string;
	readonly status: string;
	readonly importance: string;
	readonly createdDateTime?: string;
	readonly dueDateTime?: { readonly dateTime: string } | null;
	readonly body?: { readonly content?: string } | null;
	readonly checklistItems?: readonly GraphChecklistItem[];
}

type Step = Pick<TaskStepData, "title" | "completed">;

export class MicrosoftTaskRepository implements TaskRepository {
	constructor(
		private readonly client: GraphClient,
		private readonly lists: MicrosoftListRepository,
	) {}

	async all(): Promise<TaskData[]> {
		const defaultId = await this.lists.defaultId();
		const tasks: TaskData[] = [];
		for (const listId of await this.lists.ids()) {
			const found = await this.client.pages<GraphTask>(
				`${MicrosoftListRepository.path(listId)}/tasks?$expand=checklistItems`,
			);
			tasks.push(
				...found.map((task) =>
					MicrosoftTaskRepository.toTask(task, listId, listId === defaultId ? null : listId),
				),
			);
		}
		return tasks;
	}

	async create(task: TaskData): Promise<string> {
		const listId = task.listId ?? (await this.lists.defaultId());
		const created = await this.client.send<GraphTask>(
			"POST",
			`${MicrosoftListRepository.path(listId)}/tasks`,
			MicrosoftTaskRepository.toBody(task),
		);
		const id = new MicrosoftTaskId(listId, created.id);
		await this.createSteps(id, task.steps);
		return id.toString();
	}

	async update(id: string, changes: TaskChanges): Promise<void> {
		const target = MicrosoftTaskId.parse(id);
		const body = MicrosoftTaskRepository.toBody(changes);
		if (Object.keys(body).length > 0) {
			await this.client.send("PATCH", MicrosoftTaskRepository.path(target), body);
		}
		if (changes.steps !== undefined) {
			await this.replaceSteps(target, changes.steps);
		}
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", MicrosoftTaskRepository.path(MicrosoftTaskId.parse(id)));
	}

	private async replaceSteps(id: MicrosoftTaskId, steps: readonly Step[]): Promise<void> {
		const path = `${MicrosoftTaskRepository.path(id)}/checklistItems`;
		const current = await this.client.pages<GraphChecklistItem>(path);
		const unchanged =
			current.length === steps.length &&
			current.every(
				(item, index) =>
					item.displayName === steps[index]!.title && item.isChecked === steps[index]!.completed,
			);
		if (!unchanged) {
			for (const item of current) {
				await this.client.send("DELETE", `${path}/${encodeURIComponent(item.id)}`);
			}
			await this.createSteps(id, steps);
		}
	}

	private async createSteps(id: MicrosoftTaskId, steps: readonly Step[]): Promise<void> {
		for (const step of steps) {
			await this.client.send("POST", `${MicrosoftTaskRepository.path(id)}/checklistItems`, {
				displayName: step.title,
				isChecked: step.completed,
			});
		}
	}

	private static path({ list, task }: MicrosoftTaskId): string {
		return `${MicrosoftListRepository.path(list)}/tasks/${encodeURIComponent(task)}`;
	}

	private static toTask(task: GraphTask, listId: string, localListId: string | null): TaskData {
		const day = task.dueDateTime?.dateTime.slice(0, 10) ?? null;
		return {
			id: new MicrosoftTaskId(listId, task.id).toString(),
			title: task.title,
			completed: task.status === "completed",
			importance: task.importance === "high" ? "high" : "normal",
			listId: localListId,
			myDay: null,
			myDayDismissed: null,
			dueDate: day === null ? null : DueDay.toIso(day),
			note: task.body?.content ?? "",
			steps: (task.checklistItems ?? []).map((item) => ({
				id: item.id,
				title: item.displayName,
				completed: item.isChecked,
			})),
			createdAt: task.createdDateTime ?? "",
		};
	}

	private static toBody(changes: TaskChanges): Record<string, unknown> {
		const { title, completed, importance, note, dueDate } = changes;
		return {
			...(title !== undefined && { title }),
			...(completed !== undefined && { status: completed ? "completed" : "notStarted" }),
			...(importance !== undefined && { importance }),
			...(note !== undefined && { body: { content: note, contentType: "text" } }),
			...(dueDate !== undefined && {
				dueDateTime:
					dueDate === null
						? null
						: { dateTime: `${dueDate.slice(0, 10)}T00:00:00.0000000`, timeZone: "UTC" },
			}),
		};
	}
}
