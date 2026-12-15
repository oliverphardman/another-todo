import { TaskFieldParser } from "@atd/core";
import type { Task } from "../domain/task";

export interface TaskInput {
	readonly id?: unknown;
	readonly title?: unknown;
	readonly completed?: unknown;
	readonly importance?: unknown;
	readonly listId?: unknown;
	readonly myDay?: unknown;
	readonly myDayDismissed?: unknown;
	readonly position?: unknown;
	readonly steps?: unknown;
	readonly note?: unknown;
	readonly dueDate?: unknown;
	readonly remindAt?: unknown;
	readonly repeat?: unknown;
	readonly providers?: unknown;
}

export class TaskChanges {
	static apply(task: Task, input: TaskInput): Task {
		let result = task;
		if (input.title !== undefined) {
			result = result.rename(TaskFieldParser.title(input.title));
		}
		if (input.completed !== undefined) {
			result = TaskFieldParser.completed(input.completed) ? result.complete() : result.reopen();
		}
		if (input.importance !== undefined) {
			result = result.setImportance(TaskFieldParser.importance(input.importance));
		}
		if (input.listId !== undefined) {
			result = result.setList(TaskFieldParser.listId(input.listId));
		}
		if (input.myDay !== undefined) {
			result = result.setMyDay(TaskFieldParser.day(input.myDay, "myDay"));
		}
		if (input.myDayDismissed !== undefined) {
			result = result.setMyDayDismissed(
				TaskFieldParser.day(input.myDayDismissed, "myDayDismissed"),
			);
		}
		if (input.position !== undefined) {
			result = result.setPosition(TaskFieldParser.position(input.position));
		}
		if (input.steps !== undefined) {
			result = result.setSteps(TaskFieldParser.steps(input.steps));
		}
		if (input.note !== undefined) {
			result = result.setNote(TaskFieldParser.note(input.note));
		}
		if (input.dueDate !== undefined) {
			result = result.setDueDate(TaskChanges.instant(input.dueDate, "dueDate"));
		}
		if (input.remindAt !== undefined) {
			result = result.setRemindAt(TaskChanges.instant(input.remindAt, "remindAt"));
		}
		if (input.repeat !== undefined) {
			result = result.setRepeat(TaskFieldParser.repeat(input.repeat));
		}
		if (input.providers !== undefined) {
			result = result.link(input.providers);
		}
		return result;
	}

	private static instant(value: unknown, field: string): Date | null {
		const instant = TaskFieldParser.instant(value, field);
		return instant === null ? null : new Date(instant);
	}
}
