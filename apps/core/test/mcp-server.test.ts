import { describe, expect, it, vi } from "vitest";
import { McpServer, NotFoundError, type TaskBackend } from "../src";

function backend(): TaskBackend {
	return {
		listTasks: vi.fn(async () => [{ id: "t" }]),
		getTask: vi.fn(async (id: string) => ({ id })),
		createTask: vi.fn(async (fields) => fields),
		updateTask: vi.fn(async (id, fields) => ({ id, ...fields })),
		deleteTask: vi.fn(async () => undefined),
		listLists: vi.fn(async () => []),
		createList: vi.fn(async (name) => ({ name })),
		renameList: vi.fn(async (id, name) => ({ id, name })),
		deleteList: vi.fn(async () => undefined),
	};
}

const rpc = (method: string, params?: unknown, id: number | null = 1) =>
	JSON.stringify({ jsonrpc: "2.0", ...(id !== null && { id }), method, params });

const server = new McpServer("9.9.9");

interface Reply {
	readonly result: {
		readonly serverInfo?: unknown;
		readonly tools: readonly { name: string }[];
		readonly content: readonly { text: string }[];
		readonly isError: boolean;
	};
}

async function call(tasks: TaskBackend, name: string, args?: unknown) {
	const reply = await server.process(tasks, rpc("tools/call", { name, arguments: args }));
	const { content, isError } = (reply as unknown as Reply).result;
	return { isError, body: isError ? content[0]!.text : JSON.parse(content[0]!.text) };
}

const code = async (text: string) =>
	((await server.process(backend(), text)) as { error: { code: number } }).error.code;

describe("MCP protocol", () => {
	it("initializes, pings and lists the tools", async () => {
		const init = (await server.process(backend(), rpc("initialize"))) as unknown as Reply;
		expect(init.result.serverInfo).toEqual({ name: "another-todo", version: "9.9.9" });
		expect(await server.process(backend(), rpc("ping"))).toEqual({
			jsonrpc: "2.0",
			id: 1,
			result: {},
		});
		const listed = (await server.process(backend(), rpc("tools/list"))) as unknown as Reply;
		expect(listed.result.tools.map((tool) => tool.name)).toEqual([
			"list_tasks",
			"get_task",
			"create_task",
			"update_task",
			"complete_task",
			"delete_task",
			"list_lists",
			"create_list",
			"rename_list",
			"delete_list",
		]);
	});

	it("answers notifications with nothing, and reports errors with a null id", async () => {
		expect(
			await server.process(backend(), rpc("notifications/initialized", undefined, null)),
		).toBeNull();
		expect(await server.process(backend(), rpc("nope", undefined, null))).toMatchObject({
			id: null,
			error: { code: -32601 },
		});
	});

	it("returns JSON-RPC errors", async () => {
		expect(await code(rpc("nope"))).toBe(-32601);
		expect(await code(rpc("tools/call"))).toBe(-32602);
		expect(await code(rpc("tools/call", { name: 5 }))).toBe(-32602);
		expect(await code(rpc("tools/call", { name: "nope" }))).toBe(-32602);
		for (const args of [[], "x", null]) {
			expect(await code(rpc("tools/call", { name: "list_tasks", arguments: args }))).toBe(-32602);
		}
		expect(await code("{")).toBe(-32700);
		for (const text of [
			"[]",
			"null",
			"3",
			'{"jsonrpc":"1.0","method":"ping"}',
			'{"jsonrpc":"2.0"}',
		]) {
			expect(await code(text)).toBe(-32600);
		}
	});
});

describe("MCP tools", () => {
	it("passes each call to the backend with validated input", async () => {
		const tasks = backend();
		expect((await call(tasks, "list_tasks")).body).toEqual([{ id: "t" }]);
		await call(tasks, "list_tasks", { listId: "l" });
		expect(tasks.listTasks).toHaveBeenLastCalledWith("l");
		expect((await call(tasks, "get_task", { id: "t" })).body).toEqual({ id: "t" });
		expect(
			(await call(tasks, "create_task", { title: "A", dueDate: "2026-01-02", providers: {} })).body,
		).toEqual({ title: "A", dueDate: "2026-01-02T00:00:00.000Z" });
		expect((await call(tasks, "update_task", { id: "t", note: "n" })).body).toEqual({
			id: "t",
			note: "n",
		});
		expect((await call(tasks, "complete_task", { id: "t" })).body).toEqual({
			id: "t",
			completed: true,
		});
		expect((await call(tasks, "delete_task", { id: "t" })).body).toEqual({ deleted: true });
		expect((await call(tasks, "list_lists")).body).toEqual([]);
		expect((await call(tasks, "create_list", { name: "W" })).body).toEqual({ name: "W" });
		expect((await call(tasks, "rename_list", { id: "l", name: "H" })).body).toEqual({
			id: "l",
			name: "H",
		});
		expect((await call(tasks, "delete_list", { id: "l" })).body).toEqual({ deleted: true });
	});

	it("reports refused calls as tool errors without touching the backend", async () => {
		const tasks = backend();
		expect(await call(tasks, "get_task")).toEqual({ isError: true, body: "id is required" });
		expect((await call(tasks, "get_task", { id: "" })).isError).toBe(true);
		expect((await call(tasks, "create_task", {})).body).toBe("title is required");
		expect((await call(tasks, "create_task", { title: 1 })).isError).toBe(true);
		expect((await call(tasks, "create_list", {})).body).toBe("name must be a string");
		expect(tasks.createTask).not.toHaveBeenCalled();
		tasks.getTask = async () => {
			throw new NotFoundError("Task t not found");
		};
		expect(await call(tasks, "get_task", { id: "t" })).toEqual({
			isError: true,
			body: "Task t not found",
		});
	});

	it("rethrows unexpected errors", async () => {
		const tasks = backend();
		tasks.listLists = async () => {
			throw new Error("boom");
		};
		await expect(call(tasks, "list_lists")).rejects.toThrow("boom");
	});
});
