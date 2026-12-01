import { ValidationError } from "./errors";
import { ProviderLinks, type ProviderLinksRecord } from "./provider-links";
import type { Recurrence } from "./recurrence";
import type { TaskStep } from "./task-step";

export type Importance = "normal" | "high";

export interface TaskProps {
	readonly ownerId: string;
	readonly id: string;
	readonly title: string;
	readonly completed: boolean;
	readonly importance: Importance;
	readonly listId: string | null;
	readonly myDay: string | null;
	readonly myDayDismissed: string | null;
	readonly steps: readonly TaskStep[];
	readonly note: string;
	readonly position: number | null;
	readonly dueDate: Date | null;
	readonly remindAt: Date | null;
	readonly repeat: Recurrence | null;
	readonly providers: ProviderLinks;
	readonly createdAt: Date;
}

export interface TaskRecord {
	readonly ownerId: string;
	readonly id: string;
	readonly title: string;
	readonly completed: boolean;
	readonly importance: Importance;
	readonly listId?: string | null;
	readonly myDay?: string | null;
	readonly myDayDismissed?: string | null;
	readonly steps?: readonly TaskStep[];
	readonly note?: string;
	readonly position?: number | null;
	readonly dueDate: string | null;
	readonly remindAt?: string | null;
	readonly repeat?: Recurrence | null;
	readonly providers?: ProviderLinksRecord;
	readonly createdAt: string;
}

export class Task {
	private constructor(private readonly props: TaskProps) {}

	static create(ownerId: string, id: string, title: string, createdAt: Date): Task {
		return new Task({
			ownerId,
			id,
			title: Task.validateTitle(title),
			completed: false,
			importance: "normal",
			listId: null,
			myDay: null,
			myDayDismissed: null,
			steps: [],
			note: "",
			position: null,
			dueDate: null,
			remindAt: null,
			repeat: null,
			providers: ProviderLinks.NONE,
			createdAt,
		});
	}

	static restore(record: TaskRecord): Task {
		return new Task({
			ownerId: record.ownerId,
			id: record.id,
			title: record.title,
			completed: record.completed,
			importance: record.importance,
			listId: record.listId ?? null,
			myDay: record.myDay ?? null,
			myDayDismissed: record.myDayDismissed ?? null,
			steps: record.steps ?? [],
			note: record.note ?? "",
			position: record.position ?? null,
			dueDate: record.dueDate === null ? null : new Date(record.dueDate),
			remindAt: record.remindAt == null ? null : new Date(record.remindAt),
			repeat: record.repeat ?? null,
			providers: ProviderLinks.restore(record.providers),
			createdAt: new Date(record.createdAt),
		});
	}

	private static validateTitle(title: string): string {
		const trimmed = title.trim();
		if (trimmed.length === 0) {
			throw new ValidationError("Task title must not be empty");
		}
		return trimmed;
	}

	get ownerId(): string {
		return this.props.ownerId;
	}

	get id(): string {
		return this.props.id;
	}

	get title(): string {
		return this.props.title;
	}

	get completed(): boolean {
		return this.props.completed;
	}

	get importance(): Importance {
		return this.props.importance;
	}

	get listId(): string | null {
		return this.props.listId;
	}

	get myDay(): string | null {
		return this.props.myDay;
	}

	get myDayDismissed(): string | null {
		return this.props.myDayDismissed;
	}

	get steps(): readonly TaskStep[] {
		return this.props.steps;
	}

	get note(): string {
		return this.props.note;
	}

	get remindAt(): Date | null {
		return this.props.remindAt;
	}

	get repeat(): Recurrence | null {
		return this.props.repeat;
	}

	get dueDate(): Date | null {
		return this.props.dueDate;
	}

	get createdAt(): Date {
		return this.props.createdAt;
	}

	get providers(): ProviderLinks {
		return this.props.providers;
	}

	rename(title: string): Task {
		return new Task({ ...this.props, title: Task.validateTitle(title) });
	}

	complete(): Task {
		return new Task({ ...this.props, completed: true });
	}

	reopen(): Task {
		return new Task({ ...this.props, completed: false });
	}

	setImportance(importance: Importance): Task {
		return new Task({ ...this.props, importance });
	}

	setList(listId: string | null): Task {
		return new Task({ ...this.props, listId });
	}

	setMyDay(myDay: string | null): Task {
		return new Task({ ...this.props, myDay });
	}

	setMyDayDismissed(myDayDismissed: string | null): Task {
		return new Task({ ...this.props, myDayDismissed });
	}

	get position(): number | null {
		return this.props.position;
	}

	setPosition(position: number | null): Task {
		return new Task({ ...this.props, position });
	}

	setSteps(steps: readonly TaskStep[]): Task {
		return new Task({ ...this.props, steps });
	}

	setNote(note: string): Task {
		return new Task({ ...this.props, note });
	}

	setDueDate(dueDate: Date | null): Task {
		return new Task({ ...this.props, dueDate });
	}

	setRemindAt(remindAt: Date | null): Task {
		return new Task({ ...this.props, remindAt });
	}

	setRepeat(repeat: Recurrence | null): Task {
		return new Task({ ...this.props, repeat });
	}

	link(providers: unknown): Task {
		return new Task({ ...this.props, providers: this.props.providers.merge(providers) });
	}

	toRecord(): TaskRecord {
		return {
			ownerId: this.props.ownerId,
			id: this.props.id,
			title: this.props.title,
			completed: this.props.completed,
			importance: this.props.importance,
			listId: this.props.listId,
			myDay: this.props.myDay,
			myDayDismissed: this.props.myDayDismissed,
			steps: this.props.steps,
			note: this.props.note,
			position: this.props.position,
			dueDate: this.props.dueDate?.toISOString() ?? null,
			remindAt: this.props.remindAt?.toISOString() ?? null,
			repeat: this.props.repeat,
			...this.props.providers.toRecord(),
			createdAt: this.props.createdAt.toISOString(),
		};
	}

	toJSON(): Omit<TaskRecord, "ownerId"> {
		const { ownerId: _ownerId, ...view } = this.toRecord();
		return view;
	}
}
