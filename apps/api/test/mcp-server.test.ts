import { McpServer } from "@atd/core";
import { describe, expect, it } from "vitest";
import { ServiceTaskBackend } from "../src/mcp/service-task-backend";
import { rpcText } from "./support/events";
import { createServices, type TestServices } from "./support/fixtures";

function server(services: TestServices = createServices()) {
	const mcp = new McpServer("1.0.0");
	const backend = new ServiceTaskBackend("u", services.tasks, services.lists);
	return { process: (text: string) => mcp.process(backend, text) };
}

type Server = ReturnType<typeof server>;

async function call(s: Server, name: string, args?: unknown) {
	const reply = await s.process(rpcText("tools/call", { name, arguments: args }));
	return (reply as { result: any }).result;
}

describe("MCP tools on the server services", () => {
	it("drives the full tool lifecycle", async () => {
		const s = server();
		const created = await call(s, "create_task", { title: "A" });
		expect(created.isError).toBe(false);
		const id = JSON.parse(created.content[0].text).id;
		expect(JSON.parse((await call(s, "get_task", { id })).content[0].text).title).toBe("A");
		const updated = await call(s, "update_task", { id, title: "B", importance: "high" });
		expect(JSON.parse(updated.content[0].text).importance).toBe("high");
		const completed = await call(s, "complete_task", { id });
		expect(JSON.parse(completed.content[0].text).completed).toBe(true);
		expect(JSON.parse((await call(s, "list_tasks")).content[0].text)).toHaveLength(1);
		expect(JSON.parse((await call(s, "delete_task", { id })).content[0].text)).toEqual({
			deleted: true,
		});
		expect((await call(s, "get_task", { id })).isError).toBe(true);
	});

	it("creates the next occurrence of a repeating task completed through any tool", async () => {
		const s = server();
		const repeat = { frequency: "daily" };
		const dueDate = "2099-05-01T00:00:00.000Z";
		const json = async (name: string, args: unknown) =>
			JSON.parse((await call(s, name, args)).content[0].text);
		const first = await json("create_task", { title: "A", repeat, dueDate });
		expect(await json("complete_task", { id: first.id })).toMatchObject({
			completed: true,
			repeat: null,
		});
		await json("create_task", { title: "B", repeat, dueDate, completed: true });
		const third = await json("create_task", { title: "C", repeat, dueDate });
		await json("update_task", { id: third.id, completed: true });
		const tasks = await json("list_tasks", {});
		const open = tasks.filter((task: { completed: boolean }) => !task.completed);
		expect(open.map((task: { title: string }) => task.title).sort()).toEqual(["A", "B", "C"]);
		expect(open.every((task: { dueDate: string }) => task.dueDate.startsWith("2099-05-02"))).toBe(
			true,
		);
	});

	it("manages lists and filters tasks by list", async () => {
		const s = server();
		const list = JSON.parse((await call(s, "create_list", { name: "Work" })).content[0].text);
		const task = JSON.parse(
			(await call(s, "create_task", { title: "A", listId: list.id })).content[0].text,
		);
		await call(s, "create_task", { title: "B" });
		expect(task.listId).toBe(list.id);
		const filtered = await call(s, "list_tasks", { listId: list.id });
		expect(JSON.parse(filtered.content[0].text)).toHaveLength(1);
		expect(JSON.parse((await call(s, "list_tasks", {})).content[0].text)).toHaveLength(2);
		const renamed = await call(s, "rename_list", { id: list.id, name: "Home" });
		expect(JSON.parse(renamed.content[0].text).name).toBe("Home");
		expect(JSON.parse((await call(s, "list_lists")).content[0].text)).toHaveLength(1);
		expect(JSON.parse((await call(s, "delete_list", { id: list.id })).content[0].text)).toEqual({
			deleted: true,
		});
		expect(JSON.parse((await call(s, "list_tasks", {})).content[0].text)).toHaveLength(1);
		expect((await call(s, "create_list", {})).isError).toBe(true);
		expect((await call(s, "delete_list", {})).isError).toBe(true);
	});

	it("reports domain errors as tool errors", async () => {
		const s = server();
		expect(await call(s, "get_task", {})).toEqual({
			content: [{ type: "text", text: "id is required" }],
			isError: true,
		});
		expect((await call(s, "get_task", { id: "" })).isError).toBe(true);
		expect((await call(s, "create_task", { title: 1 })).isError).toBe(true);
	});

	it("rethrows unexpected errors", async () => {
		const services = createServices();
		services.tasks.list = async () => {
			throw new Error("boom");
		};
		const s = server(services);
		await expect(s.process(rpcText("tools/call", { name: "list_tasks" }))).rejects.toThrow("boom");
	});
});
