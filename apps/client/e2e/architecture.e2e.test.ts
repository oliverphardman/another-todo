import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Device } from "./device";
import { startServer, startService, type RunningService } from "./server";

describe("Another To Do with a real ATD Server", () => {
	let server: RunningService;
	const first = new Device();
	const second = new Device();

	beforeAll(async () => {
		server = await startServer();
	});

	afterAll(async () => {
		first.app.sync.stop();
		second.app.sync.stop();
		await server?.stop();
	});

	const raw = async (path: string) => {
		const token = await first.app.auth.getAccessToken();
		const reply = await fetch(`${server.url}${path}`, {
			headers: { authorization: `Bearer ${token}` },
		});
		return reply.text();
	};

	it("keeps tasks on a device that has no server", async () => {
		await first.withoutServer();
		const list = first.app.store.addList("Errands")!;
		const group = first.app.store.addGroup("Home")!;
		first.app.store.setListGroup(list, group);
		first.app.store.select(list);
		const task = first.app.store.addTask("Buy stamps")!;
		first.app.store.setNote(task, "For the postcards");
		first.app.store.addStep(task, "Find the post office");
		await first.sync();
		expect(first.app.sync.get().phase).toBe("idle");
		expect(first.app.database.get().outbox).toEqual([]);
	});

	it("uploads them when a server is connected", async () => {
		await first.connect(server.url);
		expect(first.app.sync.get()).toMatchObject({ phase: "idle", rejected: 0 });
		expect(first.app.database.get().outbox).toEqual([]);
		const stored = await raw("/tasks");
		expect(stored).toContain("Buy stamps");
		expect(stored).toContain("Find the post office");
		expect(JSON.parse(await raw("/lists")).lists[0]).toMatchObject({
			name: "Errands",
			groupId: expect.any(String),
		});
	});

	it("shows them on another device", async () => {
		await second.connect(server.url);
		expect(second.titles()).toEqual(["Buy stamps"]);
	});

	it("answers quickly with many tasks", async () => {
		for (let index = 0; index < 200; index += 1) {
			first.app.store.addTask(`Bulk ${index}`);
		}
		await first.sync();
		const started = performance.now();
		await first.sync();
		expect(performance.now() - started).toBeLessThan(5_000);
		expect(first.titles()).toHaveLength(201);
	});
});

describe("the web image's server", () => {
	it("serves the app apart from the API", async () => {
		const web = await startService("web/dist/web.mjs", "/runtime-config.js", () => ({
			WEB_DIR: resolve(__dirname, "../dist"),
			ENFORCED_SERVER_URL: "https://todo.example.com",
		}));
		expect(await (await fetch(`${web.url}/auth/callback`)).text()).toContain("Another To Do");
		expect(await (await fetch(`${web.url}/runtime-config.js`)).text()).toContain(
			"todo.example.com",
		);
		await web.stop();
	});
});
