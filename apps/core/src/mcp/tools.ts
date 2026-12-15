import { ValidationError } from "../errors";
import { TaskFieldParser } from "../tasks/task-fields";
import type { TaskBackend } from "./task-backend";

export type ToolArguments = Readonly<Record<string, unknown>>;

const TASK_PROPERTIES = {
	title: { type: "string", description: "Task title" },
	completed: { type: "boolean", description: "Whether the task is done" },
	importance: { type: "string", enum: ["normal", "high"] },
	listId: { type: ["string", "null"], description: "Id of the list the task belongs to" },
	note: { type: "string", description: "Free text note" },
	steps: {
		type: "array",
		description: "Steps (sub-tasks); replaces the whole list",
		items: {
			type: "object",
			properties: {
				id: { type: "string" },
				title: { type: "string" },
				completed: { type: "boolean" },
			},
			required: ["id", "title", "completed"],
		},
	},
	myDayDismissed: {
		type: ["string", "null"],
		description: "YYYY-MM-DD day the user removed the task from My Day",
	},
	myDay: { type: ["string", "null"], description: "YYYY-MM-DD day the task was added to My Day" },
	dueDate: { type: ["string", "null"], description: "ISO 8601 date or null" },
	repeat: {
		type: ["object", "null"],
		description: "How the task repeats, or null",
		properties: {
			frequency: { type: "string", enum: ["daily", "weekly", "monthly", "yearly"] },
			weekdays: {
				type: "array",
				items: { type: "integer", minimum: 0, maximum: 6 },
				description: "Required for weekly repeats; 0 is Sunday",
			},
			monthDay: { type: "integer", minimum: 1, maximum: 31 },
		},
		required: ["frequency"],
	},
};

const ID_PROPERTY = { id: { type: "string", description: "Resource id" } };
const NAME_PROPERTY = { name: { type: "string", description: "List name" } };

export abstract class McpTool {
	abstract readonly name: string;
	abstract readonly description: string;
	abstract readonly inputSchema: Record<string, unknown>;

	abstract execute(backend: TaskBackend, args: ToolArguments): Promise<unknown>;

	protected requireId(args: ToolArguments): string {
		if (typeof args.id !== "string" || args.id.length === 0) {
			throw new ValidationError("id is required");
		}
		return args.id;
	}

	protected requireName(args: ToolArguments): string {
		if (typeof args.name !== "string") {
			throw new ValidationError("name must be a string");
		}
		return args.name;
	}
}

class ListTasksTool extends McpTool {
	readonly name = "list_tasks";
	readonly description = "List the user's tasks, optionally only those in one list";
	readonly inputSchema = {
		type: "object",
		properties: { listId: { type: "string", description: "Only tasks in this list" } },
	};

	execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.listTasks(typeof args.listId === "string" ? args.listId : undefined);
	}
}

class GetTaskTool extends McpTool {
	readonly name = "get_task";
	readonly description = "Get a task by id";
	readonly inputSchema = { type: "object", properties: ID_PROPERTY, required: ["id"] };

	execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.getTask(this.requireId(args));
	}
}

class CreateTaskTool extends McpTool {
	readonly name = "create_task";
	readonly description = "Create a task";
	readonly inputSchema = { type: "object", properties: TASK_PROPERTIES, required: ["title"] };

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		const fields = TaskFieldParser.parse(args);
		if (fields.title === undefined) {
			throw new ValidationError("title is required");
		}
		return backend.createTask({ ...fields, title: fields.title });
	}
}

class UpdateTaskTool extends McpTool {
	readonly name = "update_task";
	readonly description = "Update fields of a task, including moving it to another list";
	readonly inputSchema = {
		type: "object",
		properties: { ...ID_PROPERTY, ...TASK_PROPERTIES },
		required: ["id"],
	};

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.updateTask(this.requireId(args), TaskFieldParser.parse(args));
	}
}

class CompleteTaskTool extends McpTool {
	readonly name = "complete_task";
	readonly description = "Mark a task as completed";
	readonly inputSchema = { type: "object", properties: ID_PROPERTY, required: ["id"] };

	execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.updateTask(this.requireId(args), { completed: true });
	}
}

class DeleteTaskTool extends McpTool {
	readonly name = "delete_task";
	readonly description = "Delete a task";
	readonly inputSchema = { type: "object", properties: ID_PROPERTY, required: ["id"] };

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		await backend.deleteTask(this.requireId(args));
		return { deleted: true };
	}
}

class ListListsTool extends McpTool {
	readonly name = "list_lists";
	readonly description = "List the user's task lists";
	readonly inputSchema = { type: "object", properties: {} };

	execute(backend: TaskBackend): Promise<unknown> {
		return backend.listLists();
	}
}

class CreateListTool extends McpTool {
	readonly name = "create_list";
	readonly description = "Create a task list";
	readonly inputSchema = { type: "object", properties: NAME_PROPERTY, required: ["name"] };

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.createList(this.requireName(args));
	}
}

class RenameListTool extends McpTool {
	readonly name = "rename_list";
	readonly description = "Rename a task list";
	readonly inputSchema = {
		type: "object",
		properties: { ...ID_PROPERTY, ...NAME_PROPERTY },
		required: ["id", "name"],
	};

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		return backend.renameList(this.requireId(args), this.requireName(args));
	}
}

class DeleteListTool extends McpTool {
	readonly name = "delete_list";
	readonly description = "Delete a task list and all tasks in it";
	readonly inputSchema = { type: "object", properties: ID_PROPERTY, required: ["id"] };

	async execute(backend: TaskBackend, args: ToolArguments): Promise<unknown> {
		await backend.deleteList(this.requireId(args));
		return { deleted: true };
	}
}

export function createTools(): McpTool[] {
	return [
		new ListTasksTool(),
		new GetTaskTool(),
		new CreateTaskTool(),
		new UpdateTaskTool(),
		new CompleteTaskTool(),
		new DeleteTaskTool(),
		new ListListsTool(),
		new CreateListTool(),
		new RenameListTool(),
		new DeleteListTool(),
	];
}
