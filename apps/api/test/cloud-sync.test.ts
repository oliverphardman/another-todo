import { SystemClock, ProviderFactory, type Fetcher } from "@atd/core";
import { describe, expect, it, vi } from "vitest";
import { AccountSecrets, MAX_ACCOUNTS } from "../src/application/account-service";
import {
	AccountLinkStore,
	CloudSyncService,
	LEASE_MS,
} from "../src/application/cloud-sync-service";
import { CloudSyncInterval } from "../src/application/cloud-sync-interval";
import { createServices } from "../src/bootstrap";
import { ConnectedAccount } from "../src/domain/connected-account";
import { DynamoConnectedAccountRepository } from "../src/infrastructure/aws/dynamo-connected-account-repository";
import { handle, SyncEntry } from "../src/sync/main";
import { CloudSyncScheduler } from "../src/composition/cloud-sync-scheduler";
import {
	DynamoSyncStateRepository,
	LINK_CHUNK_LENGTH,
} from "../src/infrastructure/aws/dynamo-sync-state-repository";
import { InMemoryDataStore } from "../src/infrastructure/memory/in-memory-data-store";
import {
	AesCredentialVault,
	environmentVault,
} from "../src/infrastructure/shared/aes-credential-vault";
import {
	EmptyQueryClient,
	FailingClient,
	FakeDocumentClient,
} from "./support/fake-document-client";
import { FakeMediaStorage } from "./support/fake-media-storage";
import { FakeTodoistService } from "./support/fake-todoist-service";
import { FakeUserDirectory } from "./support/fake-user-directory";
import { createTestApi, RecordingPusher, TEST_TABLES } from "./support/test-api";
import { event } from "./support/events";

const vault = new AesCredentialVault(Buffer.from("a secret of sufficient length"));
const todoist = { kind: "todoist", token: "good" };

function cloudApi() {
	const service = new FakeTodoistService();
	const client = new FakeDocumentClient();
	const pusher = new RecordingPusher();
	const api = createTestApi(client, pusher, new FakeUserDirectory(), {
		vault,
		publicUrl: "https://api.example.com",
		providers: new ProviderFactory(new SystemClock(), service.fetcher),
	});
	const call = (method: string, path: string, body?: unknown, user?: string) =>
		api(event({ method, path, body, sub: user }));
	return { service, client, pusher, call };
}

describe("connecting accounts", () => {
	it("verifies, stores the credentials encrypted and never returns them", async () => {
		const { call, client } = cloudApi();
		const created = await call("POST", "/accounts", {
			id: "a1",
			credentials: todoist,
			send: false,
		});
		expect(created.status).toBe(201);
		expect(created.body).toEqual({
			id: "a1",
			kind: "todoist",
			receive: true,
			send: false,
			status: "idle",
			lastSyncedAt: null,
			createdAt: expect.any(String),
			providerId: expect.any(String),
		});
		expect(JSON.stringify([...client.items.values()])).not.toContain("good");
		expect((await call("GET", "/accounts")).body.accounts).toEqual([created.body]);
		expect((await call("GET", "/config")).body.cloudSync).toBe(true);
	});

	it("is idempotent for one id and signs an account in again", async () => {
		const { call } = cloudApi();
		const first = await call("POST", "/accounts", { id: "a1", credentials: todoist });
		const again = await call("POST", "/accounts", { id: "a1", credentials: todoist });
		expect(again.body).toEqual(first.body);
		await call("POST", "/accounts", { credentials: { kind: "todoist", token: "second" } });
		expect((await call("GET", "/accounts")).body.accounts).toHaveLength(2);
	});

	it("refreshes sign-in tokens when connecting, so that it knows it can later", async () => {
		const { call, service } = cloudApi();
		const credentials = {
			kind: "google",
			clientId: "app",
			tokens: { accessToken: "a", refreshToken: "r", expiresAt: 4_000_000_000_000 },
		};
		expect((await call("POST", "/accounts", { credentials })).status).toBe(201);
		expect(service.requests).toContain("POST https://oauth2.googleapis.com/token");
		const without = { ...credentials, tokens: { accessToken: "a", expiresAt: 4_000_000_000_000 } };
		const refused = await call("POST", "/accounts", { credentials: without });
		expect(refused.status).toBe(400);
		expect(refused.body.error).toContain("Sign in to it again");
	});

	it("takes an id kept for another kind of account as a new account", async () => {
		const { call } = cloudApi();
		await call("POST", "/accounts", { id: "a1", credentials: todoist });
		const changed = await call("POST", "/accounts", {
			id: "a1",
			credentials: {
				kind: "google",
				clientId: "app",
				tokens: { accessToken: "a", refreshToken: "r", expiresAt: 0 },
			},
		});
		expect(changed.body.kind).toBe("google");
		expect((await call("GET", "/accounts")).body.accounts).toHaveLength(1);
	});

	it("connects an account once, however often it is signed in to", async () => {
		const { call } = cloudApi();
		const first = await call("POST", "/accounts", { id: "a1", credentials: todoist });
		const again = await call("POST", "/accounts", { id: "a2", credentials: todoist });
		const unnamed = await call("POST", "/accounts", { credentials: todoist });
		expect([again.body.id, unnamed.body.id]).toEqual(["a1", "a1"]);
		expect(again.body.providerId).toBe(first.body.providerId);
		expect((await call("GET", "/accounts")).body.accounts).toHaveLength(1);
	});

	it("only signs the same account in again under its id", async () => {
		const { call } = cloudApi();
		const other = { kind: "todoist", token: "other" };
		await call("POST", "/accounts", { id: "a1", credentials: todoist });
		const swapped = await call("POST", "/accounts", { id: "a1", credentials: other });
		expect(swapped.body.error).toBe("Sign in to the same account to reconnect it");
		await call("POST", "/accounts", { id: "a2", credentials: other });
		const taken = await call("POST", "/accounts", { id: "a1", credentials: other });
		expect(taken.body.error).toBe("This account is already connected");
	});

	it("learns which account it holds when it was connected before that was recorded", async () => {
		const data = new InMemoryDataStore();
		const service = new FakeTodoistService();
		const { cloud } = createServices(
			data,
			new FakeMediaStorage(),
			{ deliver: async () => undefined },
			new FakeUserDirectory(),
			undefined,
			{
				publicUrl: "https://api.example.com",
				vault,
				providers: new ProviderFactory(new SystemClock(), service.fetcher),
			},
		);
		const secret = new AccountSecrets(vault).seal("u", "old", { kind: "todoist", token: "good" });
		await data.accounts.save(ConnectedAccount.create("u", "old", "todoist", secret, new Date()));
		expect((await cloud!.accounts.list("u"))[0]!.providerId).toBeNull();
		await cloud!.sync.syncOwner("u");
		expect((await cloud!.accounts.list("u"))[0]!.providerId).not.toBeNull();
	});

	it.each([
		[401, 400],
		[403, 400],
		[503, 503],
	])("answers a provider's %i with %i", async (status, expected) => {
		const { call, service } = cloudApi();
		service.status = status;
		expect((await call("POST", "/accounts", { credentials: todoist })).status).toBe(expected);
	});

	it("refuses incomplete credentials and too many accounts", async () => {
		const { call } = cloudApi();
		expect((await call("POST", "/accounts", { credentials: { kind: "todoist" } })).status).toBe(
			400,
		);
		const user = (index: number) => ({ kind: "todoist", token: `good${index}` });
		for (let index = 0; index < MAX_ACCOUNTS; index += 1) {
			await call("POST", "/accounts", { id: `a${index}`, credentials: user(index) });
		}
		expect((await call("POST", "/accounts", { credentials: todoist })).status).toBe(400);
		expect((await call("POST", "/accounts", { id: "a0", credentials: user(0) })).status).toBe(201);
		expect((await call("POST", "/accounts", { credentials: user(1) })).status).toBe(201);
	});

	it("changes and disconnects only the caller's accounts", async () => {
		const { call } = cloudApi();
		await call("POST", "/accounts", { id: "a1", credentials: todoist });
		const changed = await call("PATCH", "/accounts/a1", { receive: false });
		expect(changed.body).toMatchObject({ receive: false, send: true });
		expect((await call("PATCH", "/accounts/a1", { send: false }, "other")).status).toBe(404);
		expect((await call("DELETE", "/accounts/a1", undefined, "other")).status).toBe(404);
		expect((await call("DELETE", "/accounts/a1")).status).toBe(204);
		expect((await call("GET", "/accounts")).body.accounts).toEqual([]);
	});

	it("is not offered by a server without it", async () => {
		const api = createTestApi();
		expect((await api(event({ method: "GET", path: "/config" }))).body.cloudSync).toBe(false);
		expect((await api(event({ method: "GET", path: "/accounts" }))).status).toBe(404);
	});
});

describe("listing and changing accounts", () => {
	it("orders accounts connected at the same moment by id", async () => {
		const data = new InMemoryDataStore();
		const at = new Date("2026-01-01T00:00:00Z");
		for (const id of ["b", "a"]) {
			await data.accounts.save(ConnectedAccount.create("u", id, "todoist", "x", at));
		}
		const { cloud } = createServices(
			data,
			new FakeMediaStorage(),
			{ deliver: async () => undefined },
			new FakeUserDirectory(),
			undefined,
			{ publicUrl: "https://api.example.com", vault },
		);
		expect((await cloud!.accounts.list("u")).map((account) => account.id)).toEqual(["a", "b"]);
	});

	it("accepts only true or false for a direction", () => {
		const account = ConnectedAccount.create("u", "a", "google", "x", new Date());
		expect(account.createdAt).toBe(account.toRecord().createdAt);
		expect(() => account.direct({ receive: "yes" })).toThrow("receive must be true or false");
	});
});

describe("syncing connected accounts", () => {
	async function connected() {
		const setup = cloudApi();
		setup.service.addProject("work", "Work");
		setup.service.addTask({ id: "t1", project_id: "work", content: "Report" });
		await setup.call("POST", "/accounts", { id: "a1", credentials: todoist });
		return setup;
	}

	it("brings tasks in, sends local ones out and tells the owner's apps", async () => {
		const { call, service, pusher } = await connected();
		await call("POST", "/lists", { name: "Garden" });
		await call("POST", "/tasks", { title: "From here" });
		const synced = await call("POST", "/accounts/sync");
		expect(synced.body.accounts[0]).toMatchObject({ status: "idle" });
		expect(synced.body.accounts[0].lastSyncedAt).not.toBeNull();
		const tasks = (await call("GET", "/tasks")).body.tasks;
		expect(tasks.map((task: { title: string }) => task.title).sort()).toEqual([
			"From here",
			"Report",
		]);
		const lists = (await call("GET", "/lists")).body.lists;
		expect(lists.map((list: { name: string }) => list.name).sort()).toEqual(["Garden", "Work"]);
		expect(
			lists.every((list: { providers?: object }) => Object.keys(list.providers!).length === 1),
		).toBe(true);
		expect(service.titles()).toEqual(["From here", "Report"]);
		expect(pusher.pushed).toEqual([]);
	});

	it("carries edits, completion, steps and deletions both ways", async () => {
		const { call, service } = await connected();
		await call("POST", "/accounts/sync");
		const [task] = (await call("GET", "/tasks")).body.tasks;
		await call("PATCH", `/tasks/${task.id}`, {
			title: "Edited",
			note: "n",
			importance: "high",
			dueDate: "2026-12-24T00:00:00.000Z",
			steps: [{ id: "s1", title: "One", completed: false }],
		});
		await call("POST", "/accounts/sync");
		expect(service.task("t1")).toMatchObject({ content: "Edited", description: "n", priority: 4 });
		service.edit("t1", { content: "Theirs", checked: true, due: null });
		service.addTask({ id: "s2", project_id: "work", parent_id: "t1", content: "Two" });
		await call("POST", "/accounts/sync");
		const after = (await call("GET", `/tasks/${task.id}`)).body;
		expect(after).toMatchObject({ title: "Theirs", completed: true, dueDate: null });
		expect(after.steps.map((step: { title: string }) => step.title)).toEqual(["One", "Two"]);
		expect(after.steps[0].id).toBe("s1");
		service.edit("t1", { checked: false, due: { date: "2027-01-02" }, content: "Open" });
		await call("POST", "/accounts/sync");
		expect((await call("GET", `/tasks/${task.id}`)).body.dueDate).toBe("2027-01-02T00:00:00.000Z");
		service.remove("t1");
		await call("POST", "/accounts/sync");
		expect((await call("GET", "/tasks")).body.tasks).toEqual([]);
	});

	it("creates the next occurrence of a repeating task with no app open", async () => {
		const { call, service } = await connected();
		await call("POST", "/accounts/sync");
		const [task] = (await call("GET", "/tasks")).body.tasks;
		await call("PATCH", `/tasks/${task.id}`, {
			repeat: { frequency: "daily" },
			dueDate: "2099-05-01T00:00:00.000Z",
		});
		await call("POST", "/accounts/sync");
		service.edit("t1", { checked: true });
		await call("POST", "/accounts/sync");
		const tasks = (await call("GET", "/tasks")).body.tasks;
		expect(tasks).toHaveLength(2);
		expect(tasks).toContainEqual(
			expect.objectContaining({ id: task.id, completed: true, repeat: null }),
		);
		expect(tasks).toContainEqual(
			expect.objectContaining({ completed: false, dueDate: "2099-05-02T00:00:00.000Z" }),
		);
		await call("POST", "/accounts/sync");
		expect(service.titles()).toEqual(["Report", "Report"]);
	});

	it("advances a repeating task completed while no account was being synced", async () => {
		const { call, service } = await connected();
		await call("PATCH", "/accounts/a1", { receive: false, send: false });
		await call("POST", "/tasks", { title: "A", completed: true, repeat: { frequency: "daily" } });
		service.requests.length = 0;
		await call("POST", "/accounts/sync");
		expect((await call("GET", "/tasks")).body.tasks).toHaveLength(2);
		expect(service.requests).toEqual([]);
	});

	it("keeps list names and deletions in step", async () => {
		const { call, service } = await connected();
		await call("POST", "/accounts/sync");
		const [list] = (await call("GET", "/lists")).body.lists;
		service.renameProject("work", "Office");
		await call("POST", "/accounts/sync");
		expect((await call("GET", `/lists/${list.id}`)).body.name).toBe("Office");
		service.removeProject("work");
		await call("POST", "/accounts/sync");
		expect((await call("GET", "/lists")).body.lists).toEqual([]);
		expect((await call("GET", "/tasks")).body.tasks).toEqual([]);
	});

	it("copes with a list deleted on both sides at once", async () => {
		const { call, service } = await connected();
		await call("POST", "/accounts/sync");
		const [list] = (await call("GET", "/lists")).body.lists;
		await call("DELETE", `/lists/${list.id}`);
		service.removeProject("work");
		const synced = await call("POST", "/accounts/sync");
		expect(synced.body.accounts[0].status).toBe("idle");
	});

	it("skips accounts turned off both ways", async () => {
		const { call, service } = await connected();
		await call("PATCH", "/accounts/a1", { receive: false, send: false });
		service.requests.length = 0;
		await call("POST", "/accounts/sync");
		expect(service.requests).toEqual([]);
	});

	it("records why an account could not be synced", async () => {
		const { call, service } = await connected();
		const written = vi.spyOn(process.stderr, "write").mockReturnValue(true);
		service.status = 401;
		let accounts = (await call("POST", "/accounts/sync")).body.accounts;
		expect(accounts[0].status).toBe("signInRequired");
		service.status = 500;
		accounts = (await call("POST", "/accounts/sync")).body.accounts;
		expect(accounts[0].status).toBe("failed");
		expect(written).toHaveBeenCalledWith(expect.stringContaining("todoist account failed"));
		written.mockRestore();
	});
});

describe("CloudSyncService", () => {
	function services(fetcher: Fetcher) {
		const data = new InMemoryDataStore();
		const channel = { deliver: vi.fn(async () => undefined) };
		const built = createServices(
			data,
			new FakeMediaStorage(),
			channel,
			new FakeUserDirectory(),
			undefined,
			{
				publicUrl: "https://api.example.com",
				vault,
				providers: new ProviderFactory(new SystemClock(), fetcher),
			},
		);
		return { data, channel, cloud: built.cloud! };
	}

	const google = {
		kind: "google",
		clientId: "app",
		tokens: { accessToken: "a", refreshToken: "first", expiresAt: 0 },
	};

	it("stores rotated credentials while keeping the latest direction", async () => {
		const service = new FakeTodoistService();
		service.expiresIn = 0;
		const { cloud, data } = services(service.fetcher);
		await cloud.accounts.connect("u", { id: "g", credentials: google });
		await cloud.sync.syncAll();
		const [account] = await data.accounts.list("u");
		const opened = new AccountSecrets(vault).open(account!);
		expect(opened).toMatchObject({ tokens: { accessToken: "renewed" } });
		expect(account!.toJSON().status).toBe("idle");
	});

	it("tells the owner's apps only when something changed", async () => {
		const service = new FakeTodoistService();
		const { cloud, channel } = services(service.fetcher);
		await cloud.accounts.connect("u", { credentials: todoist });
		await cloud.sync.syncAll();
		expect(channel.deliver).not.toHaveBeenCalled();
		service.addTask({ id: "t", project_id: "inbox", content: "New" });
		await cloud.sync.syncAll();
		expect(channel.deliver).toHaveBeenCalledWith("u");
	});

	it("leaves an owner alone while someone else is syncing them", async () => {
		const service = new FakeTodoistService();
		const { cloud, data } = services(service.fetcher);
		await cloud.accounts.connect("u", { credentials: todoist });
		await data.syncState.lease("u", new Date(), new Date(Date.now() + LEASE_MS));
		service.requests.length = 0;
		expect(await cloud.sync.syncOwner("u")).toBe(false);
		expect(service.requests).toEqual([]);
	});

	it("does not bring back an account disconnected during a sync", async () => {
		const service = new FakeTodoistService();
		const { cloud, data } = services(service.fetcher);
		const account = await cloud.accounts.connect("u", { credentials: todoist });
		service.during = () => data.accounts.delete("u", account.id);
		await cloud.sync.syncOwner("u");
		expect(await data.accounts.list("u")).toEqual([]);
	});

	it("carries on with other owners when one fails", async () => {
		const reports: string[] = [];
		const synced: string[] = [];
		const state = new InMemoryDataStore();
		const lease = vi.spyOn(state.syncState, "lease").mockImplementation(async (owner) => {
			if (owner === "a") {
				throw new Error("database offline");
			}
			synced.push(owner);
			return false;
		});
		await new CloudSyncService({
			accounts: { ...state.accounts, owners: async () => ["a", "b"] } as never,
			state: state.syncState,
			secrets: new AccountSecrets(vault),
			providers: new ProviderFactory(new SystemClock()),
			hub: {} as never,
			notifier: { notify: async () => undefined },
			clock: new SystemClock(),
			report: (message) => reports.push(message),
		}).syncAll();
		expect(synced).toEqual(["b"]);
		expect(reports).toEqual(["Cloud sync failed: Error: database offline"]);
		lease.mockRestore();
	});

	it("starts afresh when the provider account behind an account changes", async () => {
		const { syncState } = new InMemoryDataStore();
		const store = new AccountLinkStore(syncState, "u", "a");
		const links = { lists: { r: { local: "l", base: "b", mine: "m" } }, tasks: {} };
		await store.save("one", links);
		expect(await store.load("one")).toEqual(links);
		expect(await store.load("two")).toEqual({ lists: {}, tasks: {} });
		await store.clear();
		expect(await store.load("one")).toEqual({ lists: {}, tasks: {} });
	});
});

describe("DynamoDB sync state", () => {
	it("splits large records and leaves nothing behind", async () => {
		const client = new FakeDocumentClient();
		const state = new DynamoSyncStateRepository(client.asClient(), TEST_TABLES.syncState, 10);
		const links = { providerId: "p", links: { lists: {}, tasks: {} } };
		await state.save("u", "a", links);
		await state.save("u", "a", links);
		expect(client.items.size).toBeGreaterThan(2);
		const size = client.items.size;
		await state.save("u", "a", links);
		expect(client.items.size).toBe(size);
		expect(await state.load("u", "a")).toEqual(links);
		await state.forget("u", "a");
		expect(client.items.size).toBe(0);
		expect(LINK_CHUNK_LENGTH).toBeLessThan(400_000 / 3);
	});

	it("passes on failures that are not about the lease", async () => {
		const state = new DynamoSyncStateRepository(new FailingClient().asClient(), "sync");
		await expect(state.lease("u", new Date(), new Date())).rejects.toThrow("database offline");
	});
});

describe("DynamoDB account owners", () => {
	it("copes with an empty page", async () => {
		const repository = new DynamoConnectedAccountRepository(new EmptyQueryClient().asClient(), "a");
		expect(await repository.owners()).toEqual([]);
	});
});

describe("Cloud Sync entry point", () => {
	const environment = {
		TABLE_NAME: "t",
		LISTS_TABLE_NAME: "l",
		SETTINGS_TABLE_NAME: "s",
		PHOTOS_TABLE_NAME: "p",
		ATTACHMENTS_TABLE_NAME: "a",
		GROUPS_TABLE_NAME: "g",
		SHARES_TABLE_NAME: "sh",
		ACCOUNTS_TABLE_NAME: "ac",
		SYNC_TABLE_NAME: "sy",
		PHOTOS_BUCKET: "bucket",
		CONNECTIONS_TABLE_NAME: "c",
		WEBSOCKET_MANAGEMENT_URL: "https://ws.example.com/prod",
		COGNITO_USER_POOL_ID: "eu-west-1_pool",
		COGNITO_CLIENT_ID: "client",
		PUBLIC_API_URL: "https://api.example.com",
		SECRET_KEY: "x".repeat(32),
	};

	it("syncs every account when enabled and nothing otherwise", async () => {
		const syncAll = vi.spyOn(CloudSyncService.prototype, "syncAll").mockResolvedValue();
		await SyncEntry.create(environment)();
		expect(syncAll).toHaveBeenCalledTimes(1);
		await SyncEntry.create({ ...environment, CLOUD_SYNC_INTERVAL_MINUTES: "0" })();
		await SyncEntry.create({ ...environment, SECRET_KEY: "" })();
		expect(syncAll).toHaveBeenCalledTimes(1);
		for (const [name, value] of Object.entries(environment)) {
			vi.stubEnv(name, value);
		}
		await handle();
		await handle();
		expect(syncAll).toHaveBeenCalledTimes(3);
		vi.unstubAllEnvs();
		syncAll.mockRestore();
	});
});

describe("credential vault", () => {
	it("opens only what it sealed, for the same account", () => {
		const sealed = vault.seal("plain", "one");
		expect(sealed).not.toContain("plain");
		expect(vault.seal("plain", "one")).not.toBe(sealed);
		expect(vault.open(sealed, "one")).toBe("plain");
		expect(() => vault.open(sealed, "two")).toThrow();
		expect(() => vault.open("v0.a.b.c", "one")).toThrow("known format");
		expect(() => vault.open("v1.a", "one")).toThrow("known format");
		const other = new AesCredentialVault(Buffer.from("another secret of some length"));
		expect(() => other.open(sealed, "one")).toThrow();
	});

	it("needs a long enough secret, and comes from SECRET_KEY outside local data", () => {
		expect(() => new AesCredentialVault(Buffer.from("short"))).toThrow("at least 16");
		expect(environmentVault({})).toBeNull();
		expect(environmentVault({ SECRET_KEY: "x".repeat(32) })).not.toBeNull();
	});
});

describe("CLOUD_SYNC_INTERVAL_MINUTES", () => {
	it("is five minutes unless set, and zero turns Cloud Sync off", () => {
		expect(CloudSyncInterval.parse(null)).toBe(5);
		expect(CloudSyncInterval.parse("0")).toBe(0);
		expect(CloudSyncInterval.parse("1440")).toBe(1440);
		for (const value of ["-1", "1.5", "1441", "often"]) {
			expect(() => CloudSyncInterval.parse(value)).toThrow("CLOUD_SYNC_INTERVAL_MINUTES");
		}
	});
});

describe("CloudSyncScheduler", () => {
	it("syncs on its interval, never twice at once, until stopped", async () => {
		vi.useFakeTimers();
		let finish!: () => void;
		const syncAll = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
		const scheduler = new CloudSyncScheduler({ syncAll }, 2, () => undefined);
		scheduler.start();
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		expect(syncAll).toHaveBeenCalledTimes(1);
		finish();
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		expect(syncAll).toHaveBeenCalledTimes(2);
		finish();
		scheduler.stop();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(syncAll).toHaveBeenCalledTimes(2);
		vi.useRealTimers();
	});

	it("reports a failed run", async () => {
		const reports: string[] = [];
		await new CloudSyncScheduler(
			{
				syncAll: async () => {
					throw new Error("offline");
				},
			},
			1,
			(message) => reports.push(message),
		).run();
		expect(reports).toEqual(["Cloud sync failed: Error: offline"]);
	});
});
