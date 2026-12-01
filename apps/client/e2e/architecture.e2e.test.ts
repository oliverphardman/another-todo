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

	it("encrypts everything the server holds", async () => {
		await first.app.encryption.refresh();
		expect(await first.app.encryption.enable()).toBe(true);
		await first.sync();
		expect(first.app.sync.get()).toMatchObject({ phase: "idle", rejected: 0 });
		const stored = [await raw("/tasks"), await raw("/lists"), await raw("/groups")].join();
		for (const secret of ["Buy stamps", "postcards", "post office", "Errands", "Home"]) {
			expect(stored).not.toContain(secret);
		}
		expect(first.titles()).toEqual(["Buy stamps"]);
	});

	it("holds another device's changes until it has the key", async () => {
		second.app.store.addTask("Written while locked");
		await second.sync();
		expect(second.app.sync.get().phase).toBe("locked");
		expect(second.app.database.get().outbox).toHaveLength(1);
		expect(await raw("/tasks")).not.toContain("Written while locked");
		expect(await second.app.encryption.unlock(first.app.encryption.recoveryKey()!)).toBe(true);
		await second.sync();
		expect(second.titles()).toEqual(["Buy stamps", "Written while locked"]);
		await first.sync();
		expect(first.titles()).toEqual(["Buy stamps", "Written while locked"]);
		expect(await raw("/tasks")).not.toContain("Written while locked");
	});

	it("refuses what would need to read encrypted tasks", async () => {
		expect(
			await first.app.cloud.connect(
				{ kind: "todoist", token: "unused" },
				{ receive: true, send: true },
			),
		).toBe(false);
		expect(first.app.cloud.get().error).toEqual({
			message: expect.stringContaining("end-to-end encryption"),
		});
	});

	it("can be turned off again", async () => {
		expect(await first.app.encryption.disable()).toBe(true);
		await first.sync();
		expect(await raw("/tasks")).toContain("Buy stamps");
		await second.sync();
		expect(second.titles()).toEqual(["Buy stamps", "Written while locked"]);
	});

	it("answers quickly with many tasks", async () => {
		for (let index = 0; index < 200; index += 1) {
			first.app.store.addTask(`Bulk ${index}`);
		}
		await first.sync();
		const started = performance.now();
		await first.sync();
		expect(performance.now() - started).toBeLessThan(5_000);
		expect(first.titles()).toHaveLength(202);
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
