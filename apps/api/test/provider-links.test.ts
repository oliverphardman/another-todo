import { describe, expect, it } from "vitest";
import { ValidationError } from "../src/domain/errors";
import { Group } from "../src/domain/group";
import { ProviderLinks } from "../src/domain/provider-links";
import { Task } from "../src/domain/task";
import { TodoList } from "../src/domain/todo-list";
import { event, rpcEvent } from "./support/events";
import { createTestApi } from "./support/test-api";

const NOW = new Date("2026-01-01T00:00:00Z");
const MICROSOFT = "6f9619ff-8b86-8011-b42d-00c04fc964ff";

describe("ProviderLinks", () => {
	it("adds and replaces entries without dropping the others", () => {
		const links = ProviderLinks.NONE.merge({ a: "1", b: "2" }).merge({ b: "3", c: "4" });
		expect(links.toRecord()).toEqual({ providers: { a: "1", b: "3", c: "4" } });
	});

	it("is left out of records while empty", () => {
		expect(ProviderLinks.restore(undefined).toRecord()).toEqual({});
		expect(ProviderLinks.NONE.merge({}).toRecord()).toEqual({});
		expect(ProviderLinks.restore({ a: "1" }).toRecord()).toEqual({ providers: { a: "1" } });
	});

	it.each([
		["not an object", "a"],
		["null", null],
		["an array", ["a"]],
		["an empty id", { a: "" }],
		["a non-string id", { a: 1 }],
		["an overlong id", { a: "x".repeat(1025) }],
		["a bad provider id", { "a b": "1" }],
		[
			"too many providers",
			Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`p${i}`, "1"])),
		],
	])("rejects %s", (_name, value) => {
		expect(() => ProviderLinks.NONE.merge(value)).toThrow(ValidationError);
	});

	it.each([
		["tasks", Task.create("o", "t", "Task", NOW), Task.restore],
		["lists", TodoList.create("o", "l", "List", NOW), TodoList.restore],
		["groups", Group.create("o", "g", "Group", NOW), Group.restore],
	] as const)("survives storing and restoring %s", (_name, entity, restore) => {
		const stored = entity.link({ [MICROSOFT]: "remote" }).toRecord();
		expect(stored.providers).toEqual({ [MICROSOFT]: "remote" });
		expect(restore(stored as never).toRecord()).toEqual(stored);
		expect(entity.toRecord()).not.toHaveProperty("providers");
	});
});

describe.each([
	["tasks", { title: "Task" }],
	["lists", { name: "List" }],
	["groups", { name: "Group" }],
])("providers of %s over HTTP", (resource, body) => {
	it("stores them on create and merges them on update", async () => {
		const api = createTestApi();
		const created = await api(
			event({
				method: "POST",
				path: `/${resource}`,
				body: { ...body, id: "item", providers: { one: "a" } },
			}),
		);
		expect(created.status).toBe(201);
		expect(created.body.providers).toEqual({ one: "a" });
		const updated = await api(
			event({ method: "PATCH", path: `/${resource}/item`, body: { providers: { two: "b" } } }),
		);
		expect(updated.status).toBe(200);
		const listed = await api(event({ path: `/${resource}` }));
		expect(listed.body[resource][0].providers).toEqual({ one: "a", two: "b" });
	});

	it("omits them when there are none and rejects invalid ones", async () => {
		const api = createTestApi();
		const created = await api(
			event({ method: "POST", path: `/${resource}`, body: { ...body, id: "item" } }),
		);
		expect(created.body).not.toHaveProperty("providers");
		for (const providers of [{ one: "" }, { one: 1 }, { "a b": "1" }, "one"]) {
			const response = await api(
				event({ method: "PATCH", path: `/${resource}/item`, body: { providers } }),
			);
			expect(response.status).toBe(400);
		}
	});
});

describe("providers through MCP", () => {
	it("are returned with tasks", async () => {
		const api = createTestApi();
		await api(
			event({
				method: "POST",
				path: "/tasks",
				body: { title: "Linked", providers: { one: "a" } },
			}),
		);
		const result = await api(rpcEvent("tools/call", { name: "list_tasks", arguments: {} }));
		expect(JSON.stringify(result.body)).toContain("providers");
	});
});

describe("configuration", () => {
	it("advertises that provider links are stored", async () => {
		const api = createTestApi();
		const config = await api(event({ path: "/config", sub: null }));
		expect(config.body.providerLinks).toBe(true);
	});
});
