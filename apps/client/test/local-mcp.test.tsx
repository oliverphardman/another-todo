import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { NativeModules, Platform } from "react-native";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DesktopMcpListener } from "../src/mcp/desktop-mcp-listener";
import { MCP_PORT, MCP_URL } from "../src/mcp/mcp-endpoint";
import { MCP_SETTINGS_KEY, MCP_TOKEN_KEY } from "../src/mcp/mcp-keys";
import { createMcpListener } from "../src/mcp/mcp-listener-factory";
import { createMcpListener as createMacListener } from "../src/mcp/mcp-listener-factory.macos";
import { createMcpListener as createWindowsListener } from "../src/mcp/mcp-listener-factory.windows";
import { LocalData } from "../src/storage/local-data";
import { NativeSettings, type NativeSettingsModel } from "../src/ui/native-settings";
import { FakeMcpListener } from "./support/fake-mcp-listener";
import { renderApp } from "./support/render-app";
import { createTestContainer } from "./support/test-container";

const modules = NativeModules as Record<string, unknown>;

afterEach(() => {
	delete modules.AnotherToDoMcp;
	cleanup();
});

async function connected() {
	const listener = new FakeMcpListener();
	const test = createTestContainer(
		undefined,
		undefined,
		{ hosted: false },
		undefined,
		"macos",
		undefined,
		undefined,
		listener,
	);
	const { localMcp, auth } = test.container;
	await localMcp.load();
	await auth.signIn();
	await localMcp.start();
	await localMcp.setEnabled(true);
	return { ...test, listener, token: localMcp.get().token! };
}

type Connected = Awaited<ReturnType<typeof connected>>;

async function call({ listener, token }: Connected, name: string, args: unknown = {}) {
	const reply = await listener.send(token, {
		jsonrpc: "2.0",
		id: 1,
		method: "tools/call",
		params: { name, arguments: args },
	});
	const { content, isError } = (
		JSON.parse(reply.body) as { result: { content: { text: string }[]; isError: boolean } }
	).result;
	const text = content[0]!.text;
	return isError ? { error: text } : { value: JSON.parse(text) };
}

describe("local MCP server", () => {
	it("listens only once enabled and signed in, and stops with the app", async () => {
		const listener = new FakeMcpListener();
		const { container, dataStore, tokenStore } = createTestContainer(
			undefined,
			undefined,
			{},
			undefined,
			"macos",
			undefined,
			undefined,
			listener,
		);
		const { localMcp, auth } = container;
		await localMcp.load();
		expect(localMcp.get()).toEqual({ enabled: false, status: "off", token: null });
		await localMcp.start();
		await localMcp.setEnabled(true);
		expect(listener.port).toBeNull();
		await auth.signIn();
		await vi.waitFor(() => expect(localMcp.get().status).toBe("listening"));
		expect(listener.port).toBe(MCP_PORT);
		await localMcp.setEnabled(true);
		expect(localMcp.get().status).toBe("listening");
		expect(await tokenStore.get(MCP_TOKEN_KEY)).toBe("secret-1");
		expect(await dataStore.get(MCP_SETTINGS_KEY)).toBe("true");
		await localMcp.setEnabled(false);
		expect(listener.port).toBeNull();
		await localMcp.setEnabled(true);
		expect(localMcp.get().token).toBe("secret-1");
		await localMcp.stop();
		expect(listener.port).toBeNull();
		await localMcp.load();
		expect(localMcp.get()).toMatchObject({ enabled: true, token: "secret-1" });
	});

	it("says when it cannot listen, and when listening breaks", async () => {
		const app = await connected();
		const { localMcp } = app.container;
		app.listener.break();
		await vi.waitFor(() => expect(localMcp.get().status).toBe("failed"));
		app.listener.blocked = true;
		await localMcp.setEnabled(true);
		expect(localMcp.get().status).toBe("failed");
		await localMcp.setEnabled(false);
		expect(localMcp.get().status).toBe("off");
	});

	it("replaces the token at once", async () => {
		const app = await connected();
		await app.container.localMcp.resetToken();
		const ping = { jsonrpc: "2.0", id: 1, method: "ping" };
		expect((await app.listener.send(app.token, ping)).status).toBe(401);
		expect((await app.listener.send("secret-2", ping)).status).toBe(200);
	});

	it("refuses browsers, other hosts, bad tokens, other paths and other methods", async () => {
		const app = await connected();
		const { listener, token } = app;
		const status = async (head: string) => (await listener.send(token, {}, head)).status;
		expect(await status(FakeMcpListener.head(token, ["Origin: http://127.0.0.1:47823"]))).toBe(403);
		expect(await status("POST /mcp HTTP/1.1\r\nHost: evil.test")).toBe(403);
		expect(await status("POST /mcp HTTP/1.1")).toBe(403);
		expect(await status(`POST /mcp HTTP/1.1\r\nHost: localhost:${MCP_PORT}`)).toBe(401);
		expect(await status(FakeMcpListener.head(`${token}x`))).toBe(401);
		expect(await status(FakeMcpListener.head(token, [], "POST / HTTP/1.1"))).toBe(404);
		expect(await status(FakeMcpListener.head(token, [], "GET /mcp HTTP/1.1"))).toBe(405);
		const notification = { jsonrpc: "2.0", method: "notifications/initialized" };
		expect(await listener.send(token, notification)).toEqual({ status: 202, body: "" });
	});

	it("answers with a server error when a tool fails unexpectedly", async () => {
		const app = await connected();
		app.container.store.orderedLists = () => {
			throw new Error("boom");
		};
		const reply = await app.listener.send(app.token, {
			jsonrpc: "2.0",
			id: 1,
			method: "tools/call",
			params: { name: "list_lists" },
		});
		expect(reply.status).toBe(500);
	});

	it("reads and changes tasks through the store, queued for sync", async () => {
		const app = await connected();
		const { store, database } = app.container;
		const work = (await call(app, "create_list", { name: " Work " })).value;
		expect(work).toMatchObject({ name: "Work" });
		expect(store.get().selectedViewId).toBe("my-day");
		const home = (await call(app, "create_list", { name: "Home" })).value;
		const task = (await call(app, "create_task", { title: " Report ", listId: work.id })).value;
		expect(task).toMatchObject({ title: "Report", listId: work.id });
		await call(app, "create_task", { title: "Other" });
		expect((await call(app, "list_tasks")).value).toHaveLength(2);
		expect((await call(app, "list_tasks", { listId: work.id })).value).toEqual([task]);
		expect(
			(await call(app, "update_task", { id: task.id, title: " Draft ", listId: home.id })).value,
		).toMatchObject({ title: "Draft", listId: home.id });
		expect((await call(app, "update_task", { id: task.id, listId: null })).value.listId).toBeNull();
		await call(app, "update_task", { id: task.id, listId: work.id });
		await call(app, "update_task", { id: task.id, listId: null });
		const queued = database.get().outbox.length;
		await call(app, "update_task", { id: task.id });
		expect(database.get().outbox).toHaveLength(queued);
		expect((await call(app, "complete_task", { id: task.id })).value.completed).toBe(true);
		expect((await call(app, "get_task", { id: task.id })).value.completed).toBe(true);
		expect((await call(app, "rename_list", { id: home.id, name: "House" })).value.name).toBe(
			"House",
		);
		expect((await call(app, "list_lists")).value).toHaveLength(2);
		expect((await call(app, "delete_list", { id: work.id })).value).toEqual({ deleted: true });
		expect((await call(app, "delete_task", { id: task.id })).value).toEqual({ deleted: true });
		expect((await call(app, "list_tasks")).value).toHaveLength(1);
		expect(database.get().outbox.length).toBeGreaterThan(0);
	});

	it("creates the next occurrence of a repeating task it completes", async () => {
		const app = await connected();
		const repeating = { repeat: { frequency: "daily" }, dueDate: "2099-05-01" };
		const first = (await call(app, "create_task", { title: "A", ...repeating })).value;
		await call(app, "complete_task", { id: first.id });
		const second = await call(app, "create_task", { title: "B", ...repeating, completed: true });
		expect(second.value).toMatchObject({ completed: true, repeat: null });
		const open = app.container.store.get().tasks.filter((task) => !task.completed);
		expect(open.map((task) => task.title).sort()).toEqual(["A", "B"]);
	});

	it("refuses what the server would refuse", async () => {
		const app = await connected();
		const { store } = app.container;
		const own = (await call(app, "create_list", { name: "Mine" })).value;
		store.importList("shared", "Theirs", {});
		await app.container.database.apply((snapshot) => ({
			...snapshot,
			lists: snapshot.lists.map((list) =>
				list.id === "shared" ? { ...list, owned: false } : list,
			),
		}));
		const task = (await call(app, "create_task", { title: "A", listId: own.id })).value;
		const theirs = (await call(app, "create_task", { title: "B", listId: "shared" })).value;
		const refused = async (name: string, args: unknown) => (await call(app, name, args)).error;
		expect(await refused("get_task", { id: "none" })).toBe("Task none not found");
		expect(await refused("delete_task", { id: "none" })).toBe("Task none not found");
		expect(await refused("delete_list", { id: "none" })).toBe("List none not found");
		expect(await refused("create_task", { title: " " })).toBe("Task title must not be empty");
		expect(await refused("create_task", { title: "C", listId: "none" })).toBe(
			"List none does not exist",
		);
		expect(await refused("update_task", { id: task.id, listId: "none" })).toBe(
			"List none does not exist",
		);
		const owners = "A task cannot move between lists with different owners";
		expect(await refused("update_task", { id: task.id, listId: "shared" })).toBe(owners);
		expect(await refused("update_task", { id: theirs.id, listId: null })).toBe(owners);
		expect(await refused("create_list", { name: " " })).toBe("List name must not be empty");
		expect(await refused("rename_list", { id: own.id, name: " " })).toBe(
			"List name must not be empty",
		);
		expect(await refused("rename_list", { id: "shared", name: "x" })).toBe(
			"Only the owner can change a shared list",
		);
	});

	it("is forgotten with the rest of the local data", async () => {
		const { dataStore, tokenStore } = await connected();
		await LocalData.discard(dataStore, tokenStore);
		expect(await dataStore.get(MCP_SETTINGS_KEY)).toBeNull();
		expect(await tokenStore.get(MCP_TOKEN_KEY)).toBeNull();
	});

	it("is offered only where the native listener exists", async () => {
		expect(createMcpListener().available).toBe(false);
		expect(createMacListener().available).toBe(false);
		const module = {
			start: vi.fn(async () => undefined),
			nextRequest: vi.fn(async () => null),
			respond: vi.fn(),
			stop: vi.fn(async () => undefined),
			secret: vi.fn(async () => "s"),
		};
		modules.AnotherToDoMcp = module;
		for (const listener of [createMacListener(), createWindowsListener()]) {
			expect(listener.available).toBe(true);
		}
		const listener = new DesktopMcpListener(module);
		await listener.start(1);
		expect(await listener.nextRequest()).toBeNull();
		listener.respond(3, { status: 200, body: "{}" });
		await listener.stop();
		expect(await listener.secret()).toBe("s");
		expect(module.start).toHaveBeenCalledWith(1);
		expect(module.respond).toHaveBeenCalledWith(3, 200, "{}");
		const { container } = createTestContainer();
		await container.localMcp.load();
		expect(container.localMcp.available).toBe(false);
	});
});

async function press(element: HTMLElement) {
	await act(async () => {
		fireEvent.click(element);
	});
}

const SAVED = { "atd.settings": JSON.stringify({ rowStyle: "cozy" }) };

describe("local MCP settings", () => {
	it("turns on from the settings dialog and shows how to connect", async () => {
		const listener = new FakeMcpListener();
		const app = await renderApp({ platform: "windows", mcpListener: listener, saved: SAVED });
		await act(() => app.container.localMcp.start());
		await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
		const settings = within(screen.getByRole("dialog", { name: "Settings" }));
		expect(settings.queryByLabelText("Token")).toBeNull();
		expect(settings.getByText(/Strongly recommended/)).toBeTruthy();
		expect((settings.getByLabelText("Server MCP address") as HTMLInputElement).value).toBe(
			"https://api.test/mcp",
		);
		await press(settings.getByLabelText("Allow AI tools to connect"));
		expect((settings.getByLabelText("Address") as HTMLInputElement).value).toBe(MCP_URL);
		const token = () => (settings.getByLabelText("Token") as HTMLInputElement).value;
		expect(token()).toBe("secret-1");
		await press(settings.getByLabelText("Create new token"));
		expect(token()).toBe("secret-2");
		listener.blocked = true;
		await press(settings.getByLabelText("Allow AI tools to connect"));
		await press(settings.getByLabelText("Allow AI tools to connect"));
		expect(settings.getByRole("alert").textContent).toContain(String(MCP_PORT));
		await act(() => app.container.localMcp.stop());
		app.stop();
	});

	it("does not recommend a server when none is connected", async () => {
		const app = await renderApp({
			platform: "windows",
			mcpListener: new FakeMcpListener(),
			saved: SAVED,
			config: { hosted: false },
		});
		await press(screen.getByLabelText("Settings", { selector: "[role=button]" }));
		const settings = within(screen.getByRole("dialog", { name: "Settings" }));
		expect(settings.getByLabelText("Allow AI tools to connect")).toBeTruthy();
		expect(settings.queryByLabelText("Server MCP address")).toBeNull();
		app.stop();
	});

	it.each([
		{ hosted: true, addresses: ["https://api.test/mcp"] },
		{ hosted: false, addresses: [] },
	])("is part of the macOS settings window (server: $hosted)", async ({ hosted, addresses }) => {
		const platform = Platform.OS;
		const bridge = NativeSettings.bridge;
		Platform.OS = "macos";
		const models: NativeSettingsModel[] = [];
		let change: (value: { key: string; value: string }) => void = () => undefined;
		NativeSettings.bridge = {
			isAvailable: () => true,
			show: (model) => void models.push(model),
			nextChange: () => new Promise((resolve) => (change = resolve)),
		};
		const listener = new FakeMcpListener();
		const app = await renderApp({
			platform: "macos",
			mcpListener: listener,
			saved: SAVED,
			config: { hosted },
		});
		await act(() => app.container.localMcp.start());
		const rows = () => models.at(-1)!.sections.find(({ key }) => key === "mcp")!.rows;
		const apply = (key: string, value = "") => act(async () => change({ key, value }));
		expect(
			rows()
				.filter(({ key }) => key === "mcp.serverAddress")
				.map(({ value }) => value),
		).toEqual(addresses);
		await apply("mcp.enable", "true");
		await vi.waitFor(() =>
			expect(rows()).toContainEqual(
				expect.objectContaining({ key: "mcp.token", value: "secret-1" }),
			),
		);
		await apply("mcp.newToken");
		await vi.waitFor(() => expect(app.container.localMcp.get().token).toBe("secret-2"));
		listener.blocked = true;
		await apply("mcp.enable", "false");
		await apply("mcp.enable", "true");
		await vi.waitFor(() => expect(rows().at(-1)!.key).toBe("mcp.failure"));
		await act(() => app.container.localMcp.stop());
		app.stop();
		NativeSettings.bridge = bridge;
		Platform.OS = platform;
	});
});
