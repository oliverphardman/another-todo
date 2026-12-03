import {
	MICROSOFT_TASK_FIELDS,
	NO_LINKS,
	OAuthTokenRefresher,
	ProviderFactory,
	TaskContent,
	type OAuthCredentials,
	type ProviderCredentials,
	type SignedIn,
} from "@atd/core";
import * as AuthSession from "expo-auth-session";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
	AccountAuthorizers,
	BrowserAccountAuthorizer,
	TodoistAccountAuthorizer,
	UnavailableAccountAuthorizer,
} from "../src/accounts/account-authorizer";
import { AccountLinking } from "../src/accounts/account-linking";
import { AccountRegistry } from "../src/accounts/account-registry";
import { AccountSync } from "../src/accounts/account-sync";
import { DesktopOAuthSignIn } from "../src/accounts/desktop-oauth-sign-in";
import { ExpoOAuthSignIn } from "../src/accounts/expo-oauth-sign-in";
import { ExpoOAuthSignIn as MacSignIn } from "../src/accounts/expo-oauth-sign-in.macos";
import { ExpoOAuthSignIn as WindowsSignIn } from "../src/accounts/expo-oauth-sign-in.windows";
import { LegacyMicrosoftAccount } from "../src/accounts/legacy-microsoft-account";
import { LegacyMicrosoftLinks } from "../src/accounts/legacy-microsoft-links";
import { LinkLedger } from "../src/accounts/link-ledger";
import { MicrosoftIdentity } from "../src/accounts/microsoft-identity";
import { MicrosoftOffer } from "../src/accounts/microsoft-offer";
import { TodoStoreHub } from "../src/accounts/todo-store-hub";
import { AuthenticationService } from "../src/auth/authentication-service";
import { TokenRepository } from "../src/auth/token-repository";
import type { AuthStatus } from "../src/auth/authentication-service";
import { CloudAccounts } from "../src/cloud/cloud-accounts";
import { Observable } from "../src/state/observable";
import { AppSettings } from "../src/state/app-settings";
import { TodoStore } from "../src/state/todo-store";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalData } from "../src/storage/local-data";
import { LocalDatabase } from "../src/storage/local-database";
import {
	FakeOAuthSignIn,
	FakeProviderServices,
	microsoftAccessToken,
} from "./support/fake-accounts";
import { FakeCloudGateway } from "./support/fake-cloud-gateway";
import {
	FakeAuthorizationServer,
	FixedClock,
	ManualConnectivity,
	RecordingSoundPlayer,
	SequenceIds,
} from "./support/fakes";

const todoist: ProviderCredentials = { kind: "todoist", token: "t" };
const signedIn: SignedIn = { providerId: "provider", credentials: todoist };
const both = { receive: true, send: true };

function setup() {
	const data = new MemoryKeyValueStore();
	const tokens = new MemoryKeyValueStore();
	const clock = new FixedClock();
	const ids = new SequenceIds();
	const database = new LocalDatabase(new MemoryKeyValueStore());
	const settings = new AppSettings(data);
	const store = new TodoStore(
		database,
		ids,
		clock,
		{ request: () => undefined },
		new RecordingSoundPlayer(),
		settings,
	);
	const registry = new AccountRegistry(
		data,
		tokens,
		ids,
		new LegacyMicrosoftAccount(data, tokens, settings, "ms-client"),
	);
	const services = new FakeProviderServices();
	const factory = new ProviderFactory(clock, services.fetcher);
	const oauth = new FakeOAuthSignIn();
	const connectivity = new ManualConnectivity();
	const refresh = vi.fn(async () => undefined);
	const hub = new TodoStoreHub(store, ids, clock);
	const accounts = new AccountSync({
		registry,
		authorizers: new AccountAuthorizers({
			microsoft: new BrowserAccountAuthorizer("microsoft", { clientId: "ms" }, oauth),
			google: new BrowserAccountAuthorizer("google", { clientId: "g" }, oauth),
			todoist: new TodoistAccountAuthorizer(factory),
		}),
		factory,
		hub,
		ledger: (id) => new LinkLedger(data, `atd.links.${id}`),
		connectivity,
		settings,
		refresh,
	});
	const gateway = new FakeCloudGateway();
	const cloud = new CloudAccounts(
		gateway,
		new Observable<AuthStatus>("signedIn"),
		ids,
		async () => undefined,
		true,
	);
	const linking = new AccountLinking({ accounts, registry, cloud, settings });
	return {
		gateway,
		cloud,
		linking,
		data,
		tokens,
		clock,
		ids,
		database,
		settings,
		store,
		registry,
		services,
		factory,
		oauth,
		connectivity,
		refresh,
		hub,
		accounts,
	};
}

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe("AccountRegistry", () => {
	it("keeps accounts in data storage and their credentials with the tokens", async () => {
		const { registry, data, tokens, settings, ids } = setup();
		const account = await registry.add(signedIn, { receive: true, send: false });
		expect(account).toEqual({
			id: "id-1",
			kind: "todoist",
			providerId: "provider",
			receive: true,
			send: false,
		});
		expect(await data.get("atd.accounts")).not.toContain('"token"');
		const again = new AccountRegistry(
			data,
			tokens,
			ids,
			new LegacyMicrosoftAccount(data, tokens, settings, "ms-client"),
		);
		await again.load();
		expect(again.get()).toEqual([account]);
		expect(await again.credentials(account.id)).toEqual(todoist);
	});

	it("changes, re-credentials and removes accounts", async () => {
		const { registry, data, tokens } = setup();
		const first = await registry.add(signedIn, both);
		const second = await registry.add(signedIn, both);
		await data.set(`atd.links.${first.id}`, "{}");
		await registry.change(first.id, { send: false });
		expect(registry.get().map((account) => account.send)).toEqual([false, true]);
		await registry.saveCredentials(first.id, { kind: "todoist", token: "new" });
		await registry.saveCredentials("gone", todoist);
		expect(await registry.credentials(first.id)).toEqual({ kind: "todoist", token: "new" });
		expect(await tokens.get("atd.account.gone")).toBeNull();
		await registry.remove(first.id);
		expect(registry.get()).toEqual([second]);
		expect(await registry.credentials(first.id)).toBeNull();
		expect(await data.get(`atd.links.${first.id}`)).toBeNull();
	});

	it("ignores damaged records", async () => {
		const { registry, data, tokens } = setup();
		await data.set("atd.accounts", "nonsense");
		await registry.load();
		expect(registry.get()).toEqual([]);
		await data.set(
			"atd.accounts",
			JSON.stringify([
				null,
				{ id: 1 },
				{ id: "a", kind: "other", receive: true, send: true },
				{ id: "b", kind: "google", receive: 1, send: true },
				{ id: "c", kind: "google", receive: true },
				{ id: "d", kind: "google", receive: true, send: true },
				{ id: "e", kind: "google", receive: true, send: true, intervalMinutes: "soon" },
				{ id: "f", kind: "google", receive: true, send: true, intervalMinutes: 7 },
			]),
		);
		await registry.load();
		expect(registry.get().map((account) => account.id)).toEqual(["d", "f"]);
		await data.set("atd.accounts", "{}");
		await registry.load();
		expect(registry.get()).toEqual([]);
		await tokens.set("atd.account.d", "nonsense");
		expect(await registry.credentials("d")).toBeNull();
	});

	it("is discarded with the rest of the local data", async () => {
		const { registry, data, tokens } = setup();
		const account = await registry.add(signedIn, both);
		await data.set(`atd.links.${account.id}`, "{}");
		await LocalData.discard(data, tokens);
		expect(await data.get("atd.accounts")).toBeNull();
		expect(await data.get(`atd.links.${account.id}`)).toBeNull();
		expect(await tokens.get(`atd.account.${account.id}`)).toBeNull();
		await LocalData.discard(data, tokens);
	});
});

describe("a Microsoft connection from an earlier version", () => {
	const saved = { accessToken: "a", refreshToken: "r", expiresAt: 5 };

	it("becomes an account that keeps its choices", async () => {
		const { registry, data, tokens, settings } = setup();
		await data.set("atd.settings", JSON.stringify({ microsoft: { send: false } }));
		await settings.load();
		await data.set("atd.msPrefs", "enabled");
		await tokens.set("atd.msTokens", JSON.stringify(saved));
		await registry.load();
		expect(registry.get()).toEqual([
			{ id: "microsoft", kind: "microsoft", receive: true, send: false },
		]);
		expect(await registry.credentials("microsoft")).toEqual({
			kind: "microsoft",
			clientId: "ms-client",
			tokens: saved,
		});
		expect(await tokens.get("atd.msTokens")).toBeNull();
	});

	it.each([
		["nothing saved", null, "enabled"],
		["syncing turned down", JSON.stringify(saved), "declined"],
		["unreadable tokens", "nonsense", "enabled"],
		["incomplete tokens", "{}", "enabled"],
	])("is left alone with %s", async (_case, stored, decision) => {
		const { registry, data, tokens } = setup();
		await data.set("atd.msPrefs", decision);
		if (stored !== null) {
			await tokens.set("atd.msTokens", stored);
		}
		await registry.load();
		expect(registry.get()).toEqual([]);
	});

	it("keeps the links to what it already synced", async () => {
		const { data, store, hub } = setup();
		const listId = store.addList("Work")!;
		store.select(listId);
		const taskId = store.addTask("Report")!;
		await data.set(
			"atd.msLinks",
			JSON.stringify({
				lists: {
					remote: { local: listId, name: "Work" },
					default: { local: null, name: "Tasks" },
				},
				tasks: {
					one: {
						list: "remote",
						local: taskId,
						base: JSON.stringify(["Report", false, false, null, "", []]),
					},
					two: {
						list: "default",
						local: "gone",
						base: JSON.stringify(["Other", false, true, null, "", []]),
					},
				},
			}),
		);
		const links = await new LinkLedger(data, "new", new LegacyMicrosoftLinks(data)).load("id");
		expect(Object.keys(links.lists)).toEqual(["remote"]);
		expect(Object.keys(links.tasks)).toEqual(["remote/one", "default/two"]);
		expect(links.tasks["remote/one"]).toMatchObject({ local: taskId, list: "remote" });
		expect(links.tasks["default/two"]!.list).toBeNull();
		expect(links.tasks["remote/one"]!.base).toBe(links.tasks["remote/one"]!.mine);
		const content = new TaskContent(MICROSOFT_TASK_FIELDS);
		expect(content.snapshot((await hub.task(taskId))!)).toBe(links.tasks["remote/one"]!.base);
	});

	it("ignores links it cannot read, and forgets them with the ledger", async () => {
		const { data } = setup();
		const earlier = new LegacyMicrosoftLinks(data);
		const ledger = new LinkLedger(data, "new", earlier);
		expect(await ledger.load("id")).toEqual(NO_LINKS);
		await data.set("atd.msLinks", "nonsense");
		expect(await earlier.load()).toBeNull();
		await data.set("atd.msLinks", "{}");
		expect(await earlier.load()).toEqual(NO_LINKS);
		await ledger.clear();
		expect(await data.get("atd.msLinks")).toBeNull();
	});
});

describe("LinkLedger", () => {
	it("keeps links for one provider and starts empty for another or a damaged record", async () => {
		const data = new MemoryKeyValueStore();
		const ledger = new LinkLedger(data, "links");
		const links = { lists: { r: { local: "l", base: "b", mine: "m" } }, tasks: {} };
		await ledger.save("one", links);
		expect(await ledger.load("one")).toEqual(links);
		expect(await ledger.load("two")).toEqual(NO_LINKS);
		await data.set("links", JSON.stringify({ providerId: "one" }));
		expect(await ledger.load("one")).toEqual(NO_LINKS);
		await data.set("links", "nonsense");
		expect(await ledger.load("one")).toEqual(NO_LINKS);
		await ledger.clear();
		expect(await data.get("links")).toBeNull();
	});
});

describe("TodoStoreHub", () => {
	it("lets the mirror read and change the store", async () => {
		const { hub, store } = setup();
		await hub.createList({ id: "l", name: "Remote list", links: { p: "rl" } });
		await hub.createList({ id: "other", name: "Other", links: {} });
		await hub.createTask({
			id: "t",
			listId: "l",
			title: "Remote",
			completed: true,
			importance: "high",
			dueDay: "2026-12-24",
			note: "n",
			steps: [{ title: "One", completed: false }],
			links: { p: "rt" },
		});
		expect((await hub.lists())[0]).toEqual({
			id: "l",
			name: "Remote list",
			owned: true,
			links: { p: "rl" },
		});
		expect(await hub.tasks()).toEqual([await hub.task("t")]);
		expect(await hub.task("t")).toMatchObject({
			dueDay: "2026-12-24",
			importance: "high",
			links: { p: "rt" },
		});
		const stepId = store.get().tasks[0]!.steps[0]!.id;
		await hub.updateTask("t", {
			dueDay: null,
			steps: [
				{ title: "One", completed: true },
				{ title: "Two", completed: false },
			],
		});
		await hub.updateTask("t", { title: "Renamed", dueDay: "2027-01-01" });
		await hub.updateTask("missing", { title: "x" });
		await hub.linkList("missing", { q: "x" });
		store.linkList("missing", { q: "x" });
		const task = store.get().tasks[0]!;
		expect([task.title, task.dueDay, task.steps[0]!.id]).toEqual(["Renamed", "2027-01-01", stepId]);
		expect(task.steps).toHaveLength(2);
		await hub.renameList("l", "Renamed list");
		await hub.linkList("l", { q: "x" });
		await hub.linkTask("t", { q: "y" });
		expect(await hub.list("l")).toMatchObject({ name: "Renamed list", links: { q: "x" } });
		expect((await hub.task("t"))!.links).toEqual({ p: "rt", q: "y" });
		await hub.deleteTask("t");
		await hub.deleteList("l");
		expect([await hub.task("t"), await hub.list("l")]).toEqual([undefined, undefined]);
	});
});

describe("account authorizers", () => {
	it("sign in to Microsoft and Google through the browser", async () => {
		const oauth = new FakeOAuthSignIn();
		const google = new BrowserAccountAuthorizer(
			"google",
			{ clientId: "g", clientSecret: "s" },
			oauth,
		);
		expect(await google.authorize()).toEqual({
			kind: "google",
			clientId: "g",
			clientSecret: "s",
			tokens: oauth.result,
		});
		await new BrowserAccountAuthorizer("microsoft", { clientId: "m" }, oauth).authorize();
		expect(oauth.requests.map((request) => [request.redirectPath, request.parameters])).toEqual([
			["auth/google", { access_type: "offline", prompt: "consent" }],
			["auth/microsoft", { prompt: "select_account" }],
		]);
		oauth.result = null;
		expect(await google.authorize()).toBeNull();
	});

	it("check a Todoist token before accepting it", async () => {
		const { factory, services } = setup();
		const authorizer = new TodoistAccountAuthorizer(factory);
		expect(await authorizer.authorize()).toBeNull();
		expect(await authorizer.authorize("  ")).toBeNull();
		expect(await authorizer.authorize(" good ")).toEqual({ kind: "todoist", token: "good" });
		services.status = 401;
		await expect(authorizer.authorize("bad")).rejects.toThrow();
	});

	it("can be unavailable", async () => {
		const unavailable = new UnavailableAccountAuthorizer();
		expect(unavailable.available).toBe(false);
		expect(await unavailable.authorize()).toBeNull();
	});
});

describe("OAuth sign-in", () => {
	const request = {
		authorization: "https://login.test/authorize",
		token: "https://login.test/token",
		scopes: ["a", "b"],
		clientId: "client",
		redirectPath: "auth/google",
		parameters: { prompt: "consent" },
	};

	function expoSession(result: unknown, response: Record<string, unknown>) {
		const prompts: Record<string, unknown>[] = [];
		Object.assign(AuthSession, {
			AuthRequest: class {
				codeVerifier = "verifier";
				constructor(config: Record<string, unknown>) {
					prompts.push(config);
				}
				promptAsync = async () => result;
			},
			exchangeCodeAsync: async () => response,
		});
		return prompts;
	}

	it("asks with PKCE and exchanges the code on the web and phones", async () => {
		const prompts = expoSession(
			{ type: "success", params: { code: "c" } },
			{ accessToken: "a", refreshToken: "r", expiresIn: 60 },
		);
		const clock = new FixedClock();
		expect(await new ExpoOAuthSignIn("anothertodo", clock).authorize(request)).toEqual({
			accessToken: "a",
			refreshToken: "r",
			expiresAt: clock.now().getTime() + 60_000,
		});
		expect(prompts[0]).toMatchObject({
			clientId: "client",
			scopes: ["a", "b"],
			usePKCE: true,
			extraParams: { prompt: "consent" },
		});
	});

	it("assumes an hour without a refresh token, and gives up when cancelled", async () => {
		expoSession({ type: "success", params: { code: "c" } }, { accessToken: "a" });
		const clock = new FixedClock();
		const signIn = new ExpoOAuthSignIn("anothertodo", clock);
		expect(await signIn.authorize(request)).toEqual({
			accessToken: "a",
			refreshToken: null,
			expiresAt: clock.now().getTime() + 3_600_000,
		});
		expoSession({ type: "cancel" }, {});
		expect(await signIn.authorize(request)).toBeNull();
	});

	function desktop(response: Record<string, unknown>, returns = true) {
		let opened = "";
		const bodies: URLSearchParams[] = [];
		const signIn = new DesktopOAuthSignIn("anothertodo", new FixedClock(), {
			links: {
				open: async (url) => {
					opened = url;
				},
				waitFor: async () => {
					await Promise.resolve();
					return returns
						? `anothertodo://auth/google?code=c&state=${new URL(opened).searchParams.get("state")}`
						: null;
				},
			},
			fetcher: async (_url, init) => {
				bodies.push(new URLSearchParams(init.body as string));
				return new Response(JSON.stringify(response));
			},
		});
		return { signIn, bodies, opened: () => new URL(opened) };
	}

	it("goes through the system browser on desktop", async () => {
		const clock = new FixedClock();
		const full = desktop({ access_token: "a", refresh_token: "r", expires_in: 60 });
		expect(await full.signIn.authorize({ ...request, clientSecret: "secret" })).toEqual({
			accessToken: "a",
			refreshToken: "r",
			expiresAt: clock.now().getTime() + 60_000,
		});
		expect(full.opened().searchParams.get("scope")).toBe("a b");
		expect(full.bodies[0]!.get("client_secret")).toBe("secret");
		const bare = desktop({ access_token: "a" });
		expect(await bare.signIn.authorize(request)).toMatchObject({
			refreshToken: null,
			expiresAt: clock.now().getTime() + 3_600_000,
		});
		expect(bare.bodies[0]!.has("client_secret")).toBe(false);
		expect(await desktop({}, false).signIn.authorize(request)).toBeNull();
		expect(new MacSignIn("anothertodo", clock)).toBeInstanceOf(DesktopOAuthSignIn);
		expect(new WindowsSignIn("anothertodo", clock)).toBeInstanceOf(DesktopOAuthSignIn);
	});
});

describe("AccountSync", () => {
	it("mirrors every account after catching up with the server", async () => {
		const { linking, accounts, store, services, refresh, registry } = setup();
		expect(await linking.link({ kind: "todoist", place: "device" }, "token")).toBe("done");
		expect(await linking.link({ kind: "google", place: "device" })).toBe("done");
		store.addTask("Mine");
		await accounts.syncNow();
		expect(refresh).toHaveBeenCalled();
		expect(services.requests.some((call) => call.startsWith("POST https://api.todoist"))).toBe(
			true,
		);
		expect(services.requests.some((call) => call.includes("tasks.googleapis"))).toBe(true);
		expect(Object.values(accounts.get())).toContain("idle");
		expect(registry.get()).toHaveLength(2);
	});

	it("skips accounts turned off in both directions, and does nothing offline or without any", async () => {
		const { linking, accounts, refresh, connectivity, registry } = setup();
		await accounts.syncNow();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		await registry.change(registry.get()[0]!.id, { receive: false, send: false });
		await accounts.syncNow();
		expect(refresh).not.toHaveBeenCalled();
		await registry.change(registry.get()[0]!.id, { receive: true });
		connectivity.setOnline(false);
		await accounts.syncNow();
		expect(refresh).not.toHaveBeenCalled();
	});

	it("runs once more when asked during a run", async () => {
		const { linking, accounts, refresh } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		const first = accounts.syncNow();
		const second = accounts.syncNow();
		expect(second).toBe(first);
		await first;
		expect(refresh).toHaveBeenCalledTimes(2);
	});

	it("reports each account's failure on its own", async () => {
		const { linking, accounts, services, tokens, registry } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		await linking.link({ kind: "google", place: "device" });
		const [first, second] = registry.get();
		await tokens.remove(`atd.account.${first!.id}`);
		services.status = 503;
		await accounts.syncNow();
		await accounts.syncNow();
		expect(accounts.get()).toEqual({
			[first!.id]: "signInRequired",
			[second!.id]: "failed",
		});
	});

	it("saves renewed credentials", async () => {
		const { linking, accounts, oauth, registry } = setup();
		oauth.result = { accessToken: "old", refreshToken: "r", expiresAt: 0 };
		const refresher = vi
			.spyOn(OAuthTokenRefresher.prototype, "refresh")
			.mockResolvedValue({ accessToken: "new", refreshToken: null, expiresAt: 9e12 });
		await linking.link({ kind: "google", place: "device" });
		await accounts.syncNow();
		expect(refresher).toHaveBeenCalled();
		expect(await registry.credentials(registry.get()[0]!.id)).toMatchObject({
			tokens: { accessToken: "new", refreshToken: "r" },
		});
	});

	it("saves credentials renewed while syncing", async () => {
		const { linking, accounts, oauth, registry } = setup();
		oauth.result = { accessToken: "old", refreshToken: "r", expiresAt: 9e12 };
		await linking.link({ kind: "google", place: "device" });
		const { id } = registry.get()[0]!;
		const stored = (await registry.credentials(id)) as OAuthCredentials;
		await registry.saveCredentials(id, {
			...stored,
			tokens: { ...stored.tokens, expiresAt: 0 },
		});
		vi.spyOn(OAuthTokenRefresher.prototype, "refresh").mockResolvedValue({
			accessToken: "newer",
			refreshToken: null,
			expiresAt: 9e12,
		});
		await accounts.syncNow();
		expect(await registry.credentials(id)).toMatchObject({ tokens: { accessToken: "newer" } });
	});

	it("reconnects only an account it holds, learning which one it is if it never knew", async () => {
		const { accounts, registry, tokens, data } = setup();
		await data.set(
			"atd.accounts",
			JSON.stringify([{ id: "early", kind: "todoist", receive: true, send: true }]),
		);
		await registry.load();
		await registry.add(signedIn, both);
		expect(await accounts.reconnect("gone", signedIn)).toBe(false);
		expect(await accounts.reconnect("early", { ...signedIn, providerId: "learned" })).toBe(true);
		expect(registry.get().map((account) => account.providerId)).toEqual(["learned", "provider"]);
		expect(await tokens.get("atd.account.early")).not.toBeNull();
		await accounts.syncNow();
		expect(registry.get()[0]!.providerId).not.toBe("learned");
	});

	it("does not add what could not be authorized", async () => {
		const { linking, accounts, oauth, registry, services } = setup();
		oauth.result = null;
		expect(await linking.link({ kind: "google", place: "device" })).toBe("failed");
		services.status = 500;
		expect(await linking.link({ kind: "todoist", place: "device" }, "token")).toBe("failed");
		expect(registry.get()).toEqual([]);
		expect(accounts.available("google")).toBe(true);
	});

	it("forgets an account's links when it is disconnected", async () => {
		const { linking, accounts, registry, data } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		const { id } = registry.get()[0]!;
		await accounts.syncNow();
		expect(await data.get(`atd.links.${id}`)).not.toBeNull();
		await accounts.disconnect(id);
		expect(await data.get(`atd.links.${id}`)).toBeNull();
		expect(registry.get()).toEqual([]);
	});

	it("gives each account its own schedule, and drops it with the account", async () => {
		vi.useFakeTimers();
		const { linking, accounts, refresh, registry } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		await linking.link({ kind: "google", place: "device" });
		const [first, second] = registry.get();
		await registry.change(first!.id, { intervalMinutes: 10 });
		accounts.start();
		await vi.advanceTimersByTimeAsync(0);
		refresh.mockClear();
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		expect(refresh).toHaveBeenCalledTimes(1);
		await vi.advanceTimersByTimeAsync(8 * 60_000);
		const afterTen = refresh.mock.calls.length;
		expect(afterTen).toBeGreaterThan(5);
		await accounts.disconnect(second!.id);
		await vi.advanceTimersByTimeAsync(0);
		refresh.mockClear();
		await vi.advanceTimersByTimeAsync(10 * 60_000);
		expect(refresh).toHaveBeenCalledTimes(1);
		accounts.stop();
	});

	it("syncs only the account asked for, and skips one removed while waiting", async () => {
		const { linking, accounts, services, registry } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		await linking.link({ kind: "google", place: "device" });
		const [todoist, google] = registry.get();
		services.requests.length = 0;
		await accounts.syncNow(google!.id);
		expect(services.requests.some((call) => call.includes("api.todoist"))).toBe(false);
		expect(services.requests.some((call) => call.includes("tasks.googleapis"))).toBe(true);
		const running = accounts.syncNow(todoist!.id);
		await registry.remove(todoist!.id);
		await running;
		expect(accounts.get()[google!.id]).toBe("idle");
	});

	it("marks an account as syncing as soon as it is queued", async () => {
		const { linking, accounts, registry } = setup();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		const { id } = registry.get()[0]!;
		const running = accounts.syncNow(id);
		expect(accounts.get()[id]).toBe("syncing");
		await running;
		expect(accounts.get()[id]).toBe("idle");
	});

	it("syncs on a schedule, on changes and on reconnecting until stopped", async () => {
		vi.useFakeTimers();
		const { linking, accounts, settings, refresh, connectivity } = setup();
		accounts.start();
		await linking.link({ kind: "todoist", place: "device" }, "token");
		await vi.advanceTimersByTimeAsync(0);
		const runs = () => refresh.mock.calls.length;
		let seen = runs();
		await vi.advanceTimersByTimeAsync(2 * 60_000);
		expect(runs()).toBe(seen + 1);
		settings.changeSync({ intervalMinutes: 5 });
		settings.change({ confirmDelete: false });
		seen = runs();
		await vi.advanceTimersByTimeAsync(4 * 60_000);
		expect(runs()).toBe(seen);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(runs()).toBe(seen + 1);
		connectivity.setOnline(true);
		await vi.advanceTimersByTimeAsync(0);
		expect(runs()).toBe(seen + 2);
		accounts.stop();
		accounts.stop();
		await vi.advanceTimersByTimeAsync(60 * 60_000);
		expect(runs()).toBe(seen + 2);
	});
});

describe("offering Microsoft To Do", () => {
	function offering(token = microsoftAccessToken()) {
		const parts = setup();
		const server = new FakeAuthorizationServer();
		server.authorizeResult = { accessToken: token, refreshToken: "r", expiresAt: 9e12 };
		const auth = new AuthenticationService(server, new TokenRepository(parts.tokens), parts.clock);
		const offer = new MicrosoftOffer(auth, parts.registry, parts.linking, parts.data);
		return { ...parts, auth, offer };
	}

	it("recognizes Microsoft accounts of both Cognito and self-hosted servers", () => {
		expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken())).toBe(true);
		const self = `x.${btoa(JSON.stringify({ sub: "Microsoft:1" }))}.y`;
		expect(MicrosoftIdentity.isMicrosoftAccount(self)).toBe(true);
		expect(MicrosoftIdentity.isMicrosoftAccount(microsoftAccessToken("someone"))).toBe(false);
	});

	it("asks a Microsoft sign-in once, and connects when accepted", async () => {
		const { offer, auth, registry, data } = offering();
		const unwatch = offer.watch();
		expect(offer.get()).toBe(false);
		await auth.signIn();
		await vi.waitFor(() => expect(offer.get()).toBe(true));
		await offer.accept();
		expect(registry.get().map((account) => account.kind)).toEqual(["microsoft"]);
		expect(await data.get("atd.msPrefs")).toBe("enabled");
		unwatch();
	});

	it("asks again after a sign-in that was abandoned, but not after being turned down", async () => {
		const { offer, auth, oauth, data } = offering();
		await auth.signIn();
		oauth.result = null;
		await offer.accept();
		expect(await data.get("atd.msPrefs")).toBeNull();
		await offer.decline();
		offer.watch();
		await Promise.resolve();
		expect(offer.get()).toBe(false);
	});

	it("does not ask other accounts or ones already connected", async () => {
		const other = offering(microsoftAccessToken("someone"));
		await other.auth.signIn();
		other.offer.watch();
		const connected = offering();
		await connected.linking.link({ kind: "microsoft", place: "device" });
		await connected.auth.signIn();
		connected.offer.watch();
		await new Promise((resolve) => setTimeout(resolve));
		expect([other.offer.get(), connected.offer.get()]).toEqual([false, false]);
	});
});
