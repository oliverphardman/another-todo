export type Importance = "normal" | "high";

export interface RemoteStep {
	readonly title: string;
	readonly completed: boolean;
}

export interface TaskContentData {
	readonly title: string;
	readonly completed: boolean;
	readonly importance: Importance;
	readonly dueDay: string | null;
	readonly note: string;
	readonly steps: readonly RemoteStep[];
}

export type TaskField = keyof TaskContentData;

export type RemoteTaskChanges = Partial<TaskContentData>;

export interface NewRemoteTask extends TaskContentData {
	readonly listId: string | null;
	readonly origin?: string;
}

export interface RemoteTask extends NewRemoteTask {
	readonly id: string;
	readonly createdAt: string;
}

export interface RemoteList {
	readonly id: string;
	readonly name: string;
}

export interface TaskRepository {
	all(): Promise<RemoteTask[]>;
	create(task: NewRemoteTask): Promise<string>;
	update(id: string, changes: RemoteTaskChanges): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface ListRepository {
	all(): Promise<RemoteList[]>;
	create(name: string): Promise<string>;
	rename(id: string, name: string): Promise<void>;
	delete(id: string): Promise<void>;
}

export interface TodoProvider {
	readonly taskFields: readonly TaskField[];
	readonly hidesOldCompletedTasks: boolean;
	readonly tasks: TaskRepository;
	readonly lists: ListRepository;
	identify(): Promise<string>;
	address?(): Promise<string | null>;
}
