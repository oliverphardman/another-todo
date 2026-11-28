import { ProviderIds } from "../provider-ids";
import type { RemoteTaskChanges, TaskContentData, TaskField } from "../todo-provider";

export class TaskContent {
	constructor(private readonly fields: readonly TaskField[]) {}

	snapshot(task: TaskContentData): string {
		return ProviderIds.digest(
			JSON.stringify(this.fields.map((field) => TaskContent.comparable(task, field))),
		);
	}

	of(task: TaskContentData): RemoteTaskChanges {
		return TaskContent.pick(this.fields, task);
	}

	differences(task: TaskContentData, other: TaskContentData): RemoteTaskChanges {
		return TaskContent.pick(
			this.fields.filter(
				(field) =>
					JSON.stringify(TaskContent.comparable(task, field)) !==
					JSON.stringify(TaskContent.comparable(other, field)),
			),
			task,
		);
	}

	private static pick(fields: readonly TaskField[], task: TaskContentData): RemoteTaskChanges {
		return Object.fromEntries(fields.map((field) => [field, task[field]]));
	}

	private static comparable(task: TaskContentData, field: TaskField): unknown {
		return field === "steps" ? task.steps.map((step) => [step.title, step.completed]) : task[field];
	}
}
