import { describe, expect, it } from "vitest";
import { AuthorizedHttp, type Fetcher, type TokenProvider } from "../src/api/authorized-http";
import { ApiError, NetworkError } from "../src/api/errors";
import { ANOTHER_TODO_PROVIDER_ID } from "../src/providers/another-todo/another-todo-links";
import { AnotherToDoProvider } from "../src/providers/another-todo/another-todo-provider";
import {
	AuthRequiredError,
	ProviderRejectedError,
	ProviderUnavailableError,
} from "../src/providers/errors";
import { taskData } from "./support/fakes";

interface Recorded {
	method: string;
	url: string;
	headers: Record<string, string>;
	body: unknown;
}

function setup(
	respond: () => Response | Error = () => new Response(null, { status: 204 }),
	storesLinks = true,
) {
	const calls: Recorded[] = [];
	const provider = connect(
		async (url, init) => {
			calls.push({
				method: init?.method ?? "",
				url,
				headers: init?.headers as Record<string, string>,
				body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
			});
			const result = respond();
			if (result instanceof Error) {
				throw result;
			}
			return result;
		},
		{ getAccessToken: async () => "token-1" },
		storesLinks,
	);
	return { provider, calls };
}

function connect(
	fetcher?: Fetcher,
	tokens: TokenProvider = { getAccessToken: async () => "t" },
	storesLinks = true,
): AnotherToDoProvider {
	return new AnotherToDoProvider(
		new AuthorizedHttp("https://api.test", tokens, fetcher),
		storesLinks,
	);
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("AnotherToDoProvider", () => {
	it("lists lists and tasks with a bearer token", async () => {
		const lists = setup(() => json({ lists: [{ id: "l", name: "L", createdAt: "x" }] }));
		expect(await lists.provider.lists.all()).toEqual([
			{ id: "l", name: "L", createdAt: "x", providers: { [ANOTHER_TODO_PROVIDER_ID]: "l" } },
		]);
		expect(lists.calls[0]).toMatchObject({
			method: "GET",
			url: "https://api.test/lists",
			headers: { authorization: "Bearer token-1" },
		});
		const tasks = setup(() => json({ tasks: [taskData({ id: "t" })] }));
		expect((await tasks.provider.tasks.all())[0]!.id).toBe("t");
	});

	it("lists and replaces view settings", async () => {
		const listed = setup(() =>
			json({
				settings: [
					{
						id: "my-day",
						sort: "due",
						sortDescending: true,
						hideCompleted: true,
						theme: { type: "color", color: "#c0392b" },
						updatedAt: "x",
					},
					{ id: "tasks", sort: null, hideCompleted: false, theme: null, updatedAt: "x" },
				],
			}),
		);
		expect(await listed.provider.viewSettings.all()).toEqual([
			{
				id: "my-day",
				sort: "due",
				sortDescending: true,
				hideCompleted: true,
				theme: { type: "color", color: "#c0392b" },
			},
			{ id: "tasks", sort: null, sortDescending: undefined, hideCompleted: false, theme: null },
		]);
		const put = setup();
		await put.provider.viewSettings.put({
			id: "my day",
			sort: "created",
			hideCompleted: false,
			theme: null,
		});
		expect(put.calls[0]).toMatchObject({
			method: "PUT",
			url: "https://api.test/view-settings/my%20day",
			body: { sort: "created", sortDescending: false, hideCompleted: false, theme: null },
		});
	});

	it("sends the client id so creation is idempotent", async () => {
		const { provider, calls } = setup();
		await provider.lists.create({ id: "l1", name: "Work", createdAt: "x" });
		await provider.tasks.create(taskData({ id: "t1", title: "A", listId: "l1" }));
		expect(calls[0]!.body).toEqual({ id: "l1", name: "Work" });
		expect(calls[0]!.headers["content-type"]).toBe("application/json");
		expect(calls[1]!.body).toEqual({
			id: "t1",
			title: "A",
			completed: false,
			importance: "normal",
			listId: "l1",
			myDay: null,
			myDayDismissed: null,
			position: null,
			steps: [],
			note: "",
			dueDate: null,
			remindAt: null,
		});
	});

	it("sends a repeat only when there is one, so older servers keep accepting tasks", async () => {
		const { provider, calls } = setup();
		await provider.tasks.create(taskData({ id: "t1", title: "A", repeat: { frequency: "daily" } }));
		await provider.tasks.create(taskData({ id: "t2", title: "B", repeat: null }));
		expect(calls[0]!.body).toMatchObject({ repeat: { frequency: "daily" } });
		expect(calls[1]!.body).not.toHaveProperty("repeat");
	});

	it("lists, creates, renames, assigns and deletes groups", async () => {
		const groups = setup(() =>
			json({ groups: [{ id: "g", name: "G", createdAt: "x", position: 1 }] }),
		);
		expect(await groups.provider.groups.all()).toEqual([
			{
				id: "g",
				name: "G",
				createdAt: "x",
				position: 1,
				providers: { [ANOTHER_TODO_PROVIDER_ID]: "g" },
			},
		]);
		const { provider, calls } = setup();
		await provider.groups.create({ id: "g1", name: "Home", createdAt: "x" });
		await provider.groups.rename("g/1", "House");
		await provider.lists.setGroup("l1", "g1");
		await provider.lists.setGroup("l1", null);
		await provider.groups.delete("g/1");
		expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
			"POST https://api.test/groups",
			"PATCH https://api.test/groups/g%2F1",
			"PATCH https://api.test/lists/l1",
			"PATCH https://api.test/lists/l1",
			"DELETE https://api.test/groups/g%2F1",
		]);
		expect(calls[0]!.body).toEqual({ id: "g1", name: "Home" });
		expect(calls[2]!.body).toEqual({ groupId: "g1" });
		expect(calls[3]!.body).toEqual({ groupId: null });
	});

	it("updates and deletes with encoded ids", async () => {
		const { provider, calls } = setup();
		await provider.tasks.update("a b", { completed: true });
		await provider.lists.rename("l/1", "New");
		await provider.lists.move("l/2", 7);
		await provider.tasks.delete("t1");
		await provider.lists.delete("l1");
		expect(calls.map((call) => `${call.method} ${call.url}`)).toEqual([
			"PATCH https://api.test/tasks/a%20b",
			"PATCH https://api.test/lists/l%2F1",
			"PATCH https://api.test/lists/l%2F2",
			"DELETE https://api.test/tasks/t1",
			"DELETE https://api.test/lists/l1",
		]);
		expect(calls[0]!.body).toEqual({ completed: true });
		expect(calls[3]!.headers["content-type"]).toBeUndefined();
	});

	it.each([400, 403, 404, 409])("rejects a change the server refuses with %i", async (status) => {
		const { provider } = setup(() => json({ error: "title is required" }, status));
		const error = await provider.tasks
			.create(taskData({ id: "x" }))
			.catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderRejectedError);
		expect((error as Error).message).toBe("title is required");
		expect((error as Error).cause).toMatchObject({ status });
	});

	it.each([408, 429, 500, 503])("treats status %i as temporary", async (status) => {
		const { provider } = setup(() => json({ error: "later" }, status));
		await expect(provider.tasks.delete("x")).rejects.toBeInstanceOf(ProviderUnavailableError);
	});

	it("asks for sign-in when the server answers 401", async () => {
		const { provider } = setup(() => json({ error: "expired" }, 401));
		await expect(provider.tasks.all()).rejects.toBeInstanceOf(AuthRequiredError);
	});

	it("falls back to the status text when the error body is unusable", async () => {
		const missing = setup(() => new Response("{}", { status: 404, statusText: "Not Found" }));
		await expect(missing.provider.tasks.delete("x")).rejects.toThrow("Not Found");
		const html = setup(() => new Response("<html>", { status: 502, statusText: "Bad Gateway" }));
		await expect(html.provider.tasks.delete("x")).rejects.toThrow("Bad Gateway");
	});

	it("treats a connection failure as temporary", async () => {
		const { provider } = setup(() => new TypeError("failed to fetch"));
		const error = await provider.tasks.all().catch((caught: unknown) => caught);
		expect(error).toBeInstanceOf(ProviderUnavailableError);
		expect((error as Error).cause).toBeInstanceOf(NetworkError);
	});

	it("propagates sign-in errors from the token provider", async () => {
		const provider = connect(async () => new Response(null), {
			getAccessToken: async () => {
				throw new AuthRequiredError();
			},
		});
		await expect(provider.tasks.all()).rejects.toBeInstanceOf(AuthRequiredError);
	});

	it("leaves unexpected errors alone", async () => {
		const provider = connect(async () => new Response("not json", { status: 200 }));
		await expect(provider.tasks.all()).rejects.toBeInstanceOf(SyntaxError);
	});

	it("adds its own id to the links of everything it returns", async () => {
		const { provider } = setup(() =>
			json({ tasks: [taskData({ id: "t", providers: { other: "x" } })] }),
		);
		expect((await provider.tasks.all())[0]!.providers).toEqual({
			other: "x",
			[ANOTHER_TODO_PROVIDER_ID]: "t",
		});
		expect(await provider.identify()).toBe(ANOTHER_TODO_PROVIDER_ID);
	});

	it("sends other providers' ids, never its own", async () => {
		const { provider, calls } = setup();
		const providers = { other: "x", [ANOTHER_TODO_PROVIDER_ID]: "t" };
		await provider.tasks.create(taskData({ id: "t", providers }));
		await provider.lists.create({ id: "l", name: "L", createdAt: "x", providers });
		await provider.groups.create({ id: "g", name: "G", createdAt: "x", providers });
		await provider.tasks.update("t", { title: "New", providers });
		await provider.tasks.update("t", { providers });
		await provider.lists.link("l", providers);
		expect(calls.map((call) => (call.body as { providers: unknown }).providers)).toEqual(
			Array(6).fill({ other: "x" }),
		);
	});

	it("sends nothing about links to a server that cannot store them", async () => {
		const { provider, calls } = setup(undefined, false);
		const providers = { other: "x" };
		await provider.tasks.create(taskData({ id: "t", providers }));
		await provider.lists.create({ id: "l", name: "L", createdAt: "x", providers });
		await provider.tasks.update("t", { providers });
		await provider.lists.link("l", providers);
		await provider.tasks.update("t", { title: "New", providers });
		expect(calls.map((call) => call.method)).toEqual(["POST", "POST", "PATCH"]);
		for (const call of calls) {
			expect(call.body).not.toHaveProperty("providers");
		}
	});

	it("uses the global fetch by default", async () => {
		const original = globalThis.fetch;
		globalThis.fetch = (async () => json({ tasks: [] })) as typeof fetch;
		try {
			expect(await connect().tasks.all()).toEqual([]);
		} finally {
			globalThis.fetch = original;
		}
	});
});

describe("ApiError", () => {
	it("classifies permanent failures", () => {
		expect(new ApiError(400, "").isPermanent).toBe(true);
		expect(new ApiError(404, "").isPermanent).toBe(true);
		expect(new ApiError(408, "").isPermanent).toBe(false);
		expect(new ApiError(429, "").isPermanent).toBe(false);
		expect(new ApiError(500, "").isPermanent).toBe(false);
	});

	it("has sensible default messages for the other errors", () => {
		expect(new NetworkError().message).toBe("The server could not be reached");
		expect(new AuthRequiredError().message).toBe("Sign in required");
		expect(new ProviderUnavailableError().message).toBe("The provider is unavailable");
		expect(new ProviderRejectedError().message).toBe("The provider refused the change");
	});
});
