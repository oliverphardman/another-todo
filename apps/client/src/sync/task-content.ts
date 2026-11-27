import { DueDay } from "../domain/due-day";
import type { IdGenerator } from "../domain/ports";
import type { Task, TaskChanges } from "../domain/task";
import type { TaskField } from "../providers/todo-provider";

export class TaskContent {
	constructor(
		private readonly fields: readonly TaskField[],
		private readonly ids: IdGenerator,
	) {}

	snapshot(task: Task): string {
		return JSON.stringify(this.fields.map((field) => TaskContent.comparable(task, field)));
	}

	of(task: Task): TaskChanges {
		return Object.fromEntries(
			this.fields.map((field) => [field, TaskContent.value(task, field)]),
		) as TaskChanges;
	}

	incoming(source: Task, target: Task): TaskChanges {
		return {
			...this.of(source),
			...(this.fields.includes("dueDate") && {
				dueDate: source.dueDay === null ? null : DueDay.toIso(source.dueDay),
			}),
			...(this.fields.includes("steps") && {
				steps: source.steps.map((step, index) => ({
					id: target.steps[index]?.id ?? this.ids.next(),
					title: step.title,
					completed: step.completed,
				})),
			}),
		};
	}

	private static value(task: Task, field: TaskField): unknown {
		switch (field) {
			case "note":
				return task.note;
			case "steps":
				return task.steps;
			default:
				return task.data[field] ?? null;
		}
	}

	private static comparable(task: Task, field: TaskField): unknown {
		switch (field) {
			case "dueDate":
				return task.dueDay;
			case "steps":
				return task.steps.map((step) => [step.title, step.completed]);
			default:
				return TaskContent.value(task, field);
		}
	}
}
