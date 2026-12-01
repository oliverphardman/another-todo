import type { Clock } from "../../ports";
import type {
	NewRemoteTask,
	RemoteStep,
	RemoteTask,
	RemoteTaskChanges,
	TaskRepository,
} from "../../todo-provider";
import { Steps } from "../steps";
import type { TodoistClient } from "./todoist-client";
import type { TodoistListRepository } from "./todoist-list-repository";

interface TodoistTask {
	readonly id: string;
	readonly project_id: string;
	readonly parent_id?: string | null;
	readonly content: string;
	readonly description?: string | null;
	readonly priority?: number;
	readonly due?: { readonly date: string } | null;
	readonly checked?: boolean;
	readonly added_at?: string | null;
	readonly child_order?: number;
}

const HIGH_PRIORITY = 3;
const URGENT_PRIORITY = 4;
const NORMAL_PRIORITY = 1;
const COMPLETED_WINDOW_DAYS = 89;
const MS_PER_DAY = 86_400_000;

export class TodoistTaskRepository implements TaskRepository {
	constructor(
		private readonly client: TodoistClient,
		private readonly lists: TodoistListRepository,
		private readonly clock: Clock,
	) {}

	async all(): Promise<RemoteTask[]> {
		const inbox = await this.lists.inboxId();
		const found = await this.visible();
		return found
			.filter((task) => !task.parent_id)
			.map((task) => ({
				id: task.id,
				listId: task.project_id === inbox ? null : task.project_id,
				title: task.content,
				completed: task.checked === true,
				importance: (task.priority ?? NORMAL_PRIORITY) >= HIGH_PRIORITY ? "high" : "normal",
				dueDay: task.due?.date.slice(0, 10) ?? null,
				note: task.description ?? "",
				steps: TodoistTaskRepository.children(found, task.id).map(TodoistTaskRepository.toStep),
				createdAt: task.added_at ?? "",
			}));
	}

	async create(task: NewRemoteTask): Promise<string> {
		const projectId = task.listId ?? (await this.lists.inboxId());
		const created = await this.client.send<TodoistTask>("POST", "/tasks", {
			...TodoistTaskRepository.toBody(task),
			content: task.title,
			project_id: projectId,
		});
		await this.createSteps(created.id, projectId, task.steps);
		if (task.completed) {
			await this.setCompleted(created.id, true);
		}
		return created.id;
	}

	async update(id: string, changes: RemoteTaskChanges): Promise<void> {
		if (changes.completed === false) {
			await this.setCompleted(id, false);
		}
		const body = TodoistTaskRepository.toBody(changes);
		if (Object.keys(body).length > 0) {
			await this.client.send("POST", TodoistTaskRepository.path(id), body);
		}
		if (changes.steps !== undefined) {
			await this.replaceSteps(id, changes.steps);
		}
		if (changes.completed === true) {
			await this.setCompleted(id, true);
		}
	}

	async delete(id: string): Promise<void> {
		await this.client.send("DELETE", TodoistTaskRepository.path(id));
	}

	private async visible(): Promise<TodoistTask[]> {
		const now = this.clock.now().getTime();
		const active = await this.client.pages<TodoistTask>("/tasks");
		const completed = await this.client.pages<TodoistTask>("/tasks/completed/by_completion_date", {
			since: new Date(now - COMPLETED_WINDOW_DAYS * MS_PER_DAY).toISOString(),
			until: new Date(now + MS_PER_DAY).toISOString(),
		});
		const seen = new Set(active.map((task) => task.id));
		return [
			...active,
			...completed.filter((task) => !seen.has(task.id)).map((task) => ({ ...task, checked: true })),
		];
	}

	private async replaceSteps(id: string, steps: readonly RemoteStep[]): Promise<void> {
		const found = await this.visible();
		const current = TodoistTaskRepository.children(found, id);
		if (Steps.same(current.map(TodoistTaskRepository.toStep), steps)) {
			return;
		}
		const parent =
			found.find((task) => task.id === id) ??
			(await this.client.send<TodoistTask>("GET", TodoistTaskRepository.path(id)));
		for (const child of current) {
			await this.delete(child.id);
		}
		await this.createSteps(id, parent.project_id, steps);
	}

	private async createSteps(
		parentId: string,
		projectId: string,
		steps: readonly RemoteStep[],
	): Promise<void> {
		for (const step of steps) {
			const created = await this.client.send<TodoistTask>("POST", "/tasks", {
				content: step.title,
				project_id: projectId,
				parent_id: parentId,
			});
			if (step.completed) {
				await this.setCompleted(created.id, true);
			}
		}
	}

	private async setCompleted(id: string, completed: boolean): Promise<void> {
		await this.client.send(
			"POST",
			`${TodoistTaskRepository.path(id)}/${completed ? "close" : "reopen"}`,
		);
	}

	private static children(tasks: readonly TodoistTask[], parentId: string): TodoistTask[] {
		return tasks
			.filter((task) => task.parent_id === parentId)
			.sort((a, b) => (a.child_order ?? 0) - (b.child_order ?? 0));
	}

	private static toStep(task: TodoistTask): RemoteStep {
		return { title: task.content, completed: task.checked === true };
	}

	private static path(id: string): string {
		return `/tasks/${encodeURIComponent(id)}`;
	}

	private static toBody(changes: RemoteTaskChanges): Record<string, unknown> {
		const { title, importance, note, dueDay } = changes;
		return {
			...(title !== undefined && { content: title }),
			...(importance !== undefined && {
				priority: importance === "high" ? URGENT_PRIORITY : NORMAL_PRIORITY,
			}),
			...(note !== undefined && { description: note }),
			...(dueDay !== undefined &&
				(dueDay === null ? { due_string: "no date" } : { due_date: dueDay })),
		};
	}
}
