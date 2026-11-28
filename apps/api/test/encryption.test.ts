import { ProviderFactory } from "@atd/core";
import { describe, expect, it } from "vitest";
import { SystemClock } from "../src/application/ports";
import { EncryptionProfile } from "../src/domain/encryption-profile";
import { AesCredentialVault } from "../src/infrastructure/shared/aes-credential-vault";
import { event, rpcEvent } from "./support/events";
import { FakeDocumentClient } from "./support/fake-document-client";
import { FakeTodoistService } from "./support/fake-todoist-service";
import { FakeUserDirectory } from "./support/fake-user-directory";
import { createTestApi, RecordingPusher } from "./support/test-api";

const seal = (text: string, key = "k1") => `atd1.${key}.${Buffer.from(text).toString("base64url")}`;
const profile = { keyId: "k1", check: seal("check") };

function server() {
	const directory = new FakeUserDirectory();
	const api = createTestApi(new FakeDocumentClient(), new RecordingPusher(), directory, {
		vault: new AesCredentialVault(Buffer.from("a secret of sufficient length")),
		providers: new ProviderFactory(new SystemClock(), new FakeTodoistService().fetcher),
	});
	const call = (method: string, path: string, body?: unknown, sub?: string) =>
		api(event({ method, path, body, sub }));
	return { api, call, directory };
}

async function encrypted() {
	const setup = server();
	expect((await setup.call("PUT", "/encryption", profile)).status).toBe(200);
	return setup;
}

describe("turning encryption on and off", () => {
	it("starts off, remembers the key's check and never the key", async () => {
		const { call } = server();
		expect((await call("GET", "/config")).body.encryption).toBe(true);
		expect((await call("GET", "/encryption")).body).toEqual({
			enabled: false,
			keyId: null,
			check: null,
		});
		const on = { enabled: true, ...profile };
		expect((await call("PUT", "/encryption", profile)).body).toEqual(on);
		expect((await call("PUT", "/encryption", profile)).body).toEqual(on);
		expect((await call("GET", "/encryption")).body).toEqual(on);
		expect((await call("GET", "/encryption", undefined, "other")).body.enabled).toBe(false);
		const other = await call("PUT", "/encryption", { keyId: "k2", check: seal("check", "k2") });
		expect(other.status).toBe(409);
		expect((await call("DELETE", "/encryption")).status).toBe(204);
		expect((await call("GET", "/encryption")).body.enabled).toBe(false);
	});

	it("refuses a check that its key did not seal", async () => {
		const { call } = server();
		expect((await call("PUT", "/encryption", { keyId: "k1", check: "plain" })).status).toBe(400);
		expect((await call("PUT", "/encryption", { keyId: "k1" })).status).toBe(400);
	});

	it("needs both the key's name and its check", () => {
		expect(() => EncryptionProfile.create("u", undefined, undefined, new Date())).toThrow(
			"keyId and check are required",
		);
	});

	it("waits until nothing the server must read is left", async () => {
		const { call, directory } = server();
		const list = (await call("POST", "/lists", { name: "Work" })).body;
		const task = (await call("POST", "/tasks", { title: "T" })).body;
		const refused = async (reason: string) => {
			const reply = await call("PUT", "/encryption", profile);
			expect(reply.status).toBe(409);
			expect(reply.body.error).toContain(reason);
		};
		await call("POST", "/accounts", { id: "a", credentials: { kind: "todoist", token: "t" } });
		await refused("accounts");
		await call("DELETE", "/accounts/a");
		directory.register("friend@example.com", "friend");
		await call("POST", `/lists/${list.id}/shares`, { email: "friend@example.com" });
		await refused("sharing");
		await call("DELETE", `/lists/${list.id}/shares/friend`);
		const file = await call("POST", `/tasks/${task.id}/attachments`, {
			name: "a.pdf",
			contentType: "application/pdf",
			size: 3,
		});
		await refused("attached files");
		await call("DELETE", `/tasks/${task.id}/attachments/${file.body.attachment.id}`);
		expect((await call("PUT", "/encryption", profile)).status).toBe(200);
	});
});

describe("an encrypted account", () => {
	it("stores sealed content, including long notes and steps", async () => {
		const { call } = await encrypted();
		const group = await call("POST", "/groups", { name: seal("Group") });
		const list = await call("POST", "/lists", { name: seal("List") });
		const task = await call("POST", "/tasks", {
			title: seal("Title"),
			listId: list.body.id,
			note: seal("n".repeat(20_000)),
			steps: [{ id: "s", title: seal("s".repeat(256)), completed: false }],
		});
		expect([group.status, list.status, task.status]).toEqual([201, 201, 201]);
		const changed = await call("PATCH", `/tasks/${task.body.id}`, { completed: true, note: "" });
		expect(changed.status).toBe(200);
	});

	it.each([
		["a task title", "POST", "/tasks", { title: "Plain" }],
		["a title sealed with another key", "POST", "/tasks", { title: seal("x", "k2") }],
		["a note", "POST", "/tasks", { title: seal("t"), note: "Plain" }],
		[
			"a step",
			"POST",
			"/tasks",
			{ title: seal("t"), steps: [{ id: "s", title: "Plain", completed: false }] },
		],
		["a list name", "POST", "/lists", { name: "Plain" }],
		["a group name", "POST", "/groups", { name: "Plain" }],
	])("refuses %s in the clear", async (_what, method, path, body) => {
		const { call } = await encrypted();
		expect((await call(method, path, body)).status).toBe(409);
		expect((await call("GET", path)).body).toMatchObject({});
	});

	it("still allows changes around content written before encryption", async () => {
		const { call } = server();
		const group = (await call("POST", "/groups", { name: "Old group" })).body;
		const list = (await call("POST", "/lists", { name: "Old list" })).body;
		const task = (await call("POST", "/tasks", { title: "Old task" })).body;
		await call("PUT", "/encryption", profile);
		expect((await call("PATCH", `/tasks/${task.id}`, { completed: true })).status).toBe(200);
		expect((await call("PATCH", `/lists/${list.id}`, { groupId: group.id })).status).toBe(200);
		expect((await call("DELETE", `/groups/${group.id}`)).status).toBe(204);
		expect((await call("PATCH", `/tasks/${task.id}`, { title: "New" })).status).toBe(409);
		expect((await call("PATCH", `/tasks/${task.id}`, { title: seal("New") })).status).toBe(200);
		expect((await call("PATCH", `/lists/${list.id}`, { name: seal("New") })).status).toBe(200);
		expect((await call("DELETE", `/lists/${list.id}`)).status).toBe(204);
	});

	it("keeps the plain limits for plain text", async () => {
		const { call } = server();
		const long = await call("POST", "/tasks", { title: "t", note: "n".repeat(10_001) });
		expect(long.status).toBe(400);
	});

	it("turns away everything that would need to read it", async () => {
		const { api, call, directory } = await encrypted();
		const list = (await call("POST", "/lists", { name: seal("List") })).body;
		const task = (await call("POST", "/tasks", { title: seal("t") })).body;
		const connect = await call("POST", "/accounts", {
			credentials: { kind: "todoist", token: "t" },
		});
		directory.register("friend@example.com", "friend");
		const share = await call("POST", `/lists/${list.id}/shares`, { email: "friend@example.com" });
		const attach = await call("POST", `/tasks/${task.id}/attachments`, {
			name: "a",
			contentType: "text/plain",
			size: 1,
		});
		const mcp = await api(rpcEvent("tools/list"));
		for (const reply of [connect, share, attach, mcp]) {
			expect(reply.status).toBe(409);
			expect(reply.body.error).toContain("end-to-end encryption");
		}
	});

	it("cannot be shared with", async () => {
		const { call, directory } = server();
		await call("PUT", "/encryption", profile, "friend");
		directory.register("friend@example.com", "friend");
		const list = (await call("POST", "/lists", { name: "Mine" })).body;
		const reply = await call("POST", `/lists/${list.id}/shares`, { email: "friend@example.com" });
		expect(reply.status).toBe(409);
		expect(reply.body.error).toContain("that person");
	});
});
