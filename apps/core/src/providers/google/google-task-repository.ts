import type {
	NewRemoteTask,
	RemoteStep,
	RemoteTask,
	RemoteTaskChanges,
	TaskRepository,
} from "../../todo-provider";
import { ListTaskId } from "../list-task-id";
import { Steps } from "../steps";
import type { GoogleClient } from "./google-client";
import type { GoogleListRepository } from "./google-list-repository";

interface GoogleTask {
	readonly id: string;
	readonly title?: string;
	readonly notes?: string;
	readonly status?: string;
	readonly due?: string;
	readonly updated?: string;
	readonly parent?: string;
	readonly position?: string;
	readonly deleted?: boolean;
}

export class GoogleTaskRepository implements TaskRepository {
	constructor(
		private readonly client: GoogleClient,
		private readonly lists: GoogleListRepository,
	) {}

	async all(): Promise<RemoteTask[]> {
		const defaultId = await this.lists.defaultId();
		const tasks: RemoteTask[] = [];
		for (const listId of await this.lists.ids()) {
			const found = await this.inList(listId);
			tasks.push(
				...found
					.filter((task) => task.parent === undefined)
					.map((task) => ({
						id: new ListTaskId(listId, task.id).toString(),
						listId: listId === defaultId ? null : listId,
						title: task.title ?? "",
						completed: task.status === "completed",
						importance: "normal" as const,
						dueDay: task.due?.slice(0, 10) ?? null,
						note: task.notes ?? "",
						steps: GoogleTaskRepository.children(found, task.id).map(GoogleTaskRepository.toStep),
						createdAt: task.updated ?? "",
					})),
			);
		}
		return tasks;
	}

	async create(task: NewRemoteTask): Promise<string> {
		const listId = task.listId ?? (await this.lists.defaultId());
		const created = await this.client.send<GoogleTask>(
			"POST",
			GoogleTaskRepository.collection(listId),
			GoogleTaskRepository.toBody(task),
		);
		const id = new ListTaskId(listId, created.id);
		await this.createSteps(id, task.steps);
		return id.toString();
	}

	async update(id: string, changes: RemoteTaskChanges): Promise<void> {
		const target = ListTaskId.parse(id);
		const body = GoogleTaskRepository.toBody(changes);
		if (Object.keys(body).length > 0) {
			await this.client.send("PATCH", GoogleTaskRepository.path(target), body);
		}
		if (changes.steps !== undefined) {
			await this.replaceSteps(target, changes.steps);
		}
	}

	async delete(id: string): Promise<void> {
		const target = ListTaskId.parse(id);
		const children = GoogleTaskRepository.children(await this.inList(target.list), target.task);
		for (const child of children) {
			await this.remove(new ListTaskId(target.list, child.id));
		}
		await this.remove(target);
	}

	private async inList(listId: string): Promise<GoogleTask[]> {
		const found = await this.client.pages<GoogleTask>(GoogleTaskRepository.collection(listId), {
			showCompleted: "true",
			showHidden: "true",
		});
		return found.filter((task) => task.deleted !== true);
	}

	private async replaceSteps(id: ListTaskId, steps: readonly RemoteStep[]): Promise<void> {
		const current = GoogleTaskRepository.children(await this.inList(id.list), id.task);
		if (!Steps.same(current.map(GoogleTaskRepository.toStep), steps)) {
			for (const child of current) {
				await this.remove(new ListTaskId(id.list, child.id));
			}
			await this.createSteps(id, steps);
		}
	}

	private async createSteps(id: ListTaskId, steps: readonly RemoteStep[]): Promise<void> {
		let previous: string | null = null;
		for (const step of steps) {
			const query: URLSearchParams = new URLSearchParams({
				parent: id.task,
				...(previous !== null && { previous }),
			});
			const created: GoogleTask = await this.client.send<GoogleTask>(
				"POST",
				`${GoogleTaskRepository.collection(id.list)}?${query.toString()}`,
				GoogleTaskRepository.toBody(step),
			);
			previous = created.id;
		}
	}

	private async remove(id: ListTaskId): Promise<void> {
		await this.client.send("DELETE", GoogleTaskRepository.path(id));
	}

	private static children(tasks: readonly GoogleTask[], parentId: string): GoogleTask[] {
		return tasks
			.filter((task) => task.parent === parentId)
			.sort((a, b) => (a.position ?? "").localeCompare(b.position ?? ""));
	}

	private static toStep(task: GoogleTask): RemoteStep {
		return { title: task.title ?? "", completed: task.status === "completed" };
	}

	private static collection(listId: string): string {
		return `/lists/${encodeURIComponent(listId)}/tasks`;
	}

	private static path({ list, task }: ListTaskId): string {
		return `${GoogleTaskRepository.collection(list)}/${encodeURIComponent(task)}`;
	}

	private static toBody(changes: RemoteTaskChanges): Record<string, unknown> {
		const { title, completed, note, dueDay } = changes;
		return {
			...(title !== undefined && { title }),
			...(completed !== undefined && { status: completed ? "completed" : "needsAction" }),
			...(note !== undefined && { notes: note }),
			...(dueDay !== undefined && {
				due: dueDay === null ? null : `${dueDay}T00:00:00.000Z`,
			}),
		};
	}
}
