import { ProviderUnavailableError } from "@atd/core";
import { randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, NetworkError } from "../src/api/errors";
import { AuthorizedHttp } from "../src/api/authorized-http";
import { createContainer } from "../src/container";
import { AnotherToDoProvider } from "../src/providers/another-todo/another-todo-provider";
import { Task } from "../src/domain/task";
import { DesktopRandom } from "../src/encryption/desktop-random";
import { EncryptedProvider } from "../src/encryption/encrypted-provider";
import { EncryptionLockedError } from "../src/encryption/encryption-errors";
import { ENCRYPTION_KEY, EncryptionService } from "../src/encryption/encryption-service";
import { FilledRandom } from "../src/encryption/filled-random";
import { HttpEncryptionGateway } from "../src/encryption/http-encryption-gateway";
import { RecoveryKey } from "../src/encryption/recovery-key";
import { createSecureRandom } from "../src/encryption/secure-random";
import { createSecureRandom as androidRandom } from "../src/encryption/secure-random.android";
import { createSecureRandom as iosRandom } from "../src/encryption/secure-random.ios";
import { createSecureRandom as macRandom } from "../src/encryption/secure-random.macos";
import { createSecureRandom as windowsRandom } from "../src/encryption/secure-random.windows";
import { TextCipher } from "../src/encryption/text-cipher";
import { MemoryKeyValueStore } from "../src/storage/key-value-store";
import { LocalDatabase } from "../src/storage/local-database";
import { SyncEngine } from "../src/sync/sync-engine";
import { FakeEncryptionGateway } from "./support/fake-encryption-gateway";
import { taskData } from "./support/fakes";
import { InMemoryTodoProvider } from "./support/in-memory-todo-provider";
import { createTestContainer, TEST_CONFIG } from "./support/test-container";

vi.mock("expo-crypto", () => ({
	getRandomValues: (array: Uint8Array) => array.fill(5),
}));

const random = new FilledRandom((array) => void array.set(randomBytes(array.length)));

afterEach(() => {
	vi.unstubAllGlobals();
});

function service(options: { available?: boolean; random?: typeof random | null } = {}) {
	const gateway = new FakeEncryptionGateway();
	const tokens = new MemoryKeyValueStore();
	const data = { synchronize: vi.fn(async () => true), rewrite: vi.fn() };
	const encryption = new EncryptionService(
		gateway,
		tokens,
		options.random === undefined ? random : options.random,
		options.available ?? true,
	);
	encryption.attach(data);
	return { gateway, tokens, data, encryption };
}

describe("TextCipher", () => {
	const cipher = new TextCipher(RecoveryKey.generate(random), random);

	it("seals text so that only the same key reads it", () => {
		const sealed = cipher.seal("Buy milk 🥛");
		expect(sealed).toMatch(new RegExp(`^atd1\\.${cipher.keyId}\\.[A-Za-z0-9_-]+$`));
		expect(sealed).not.toContain("milk");
		expect(cipher.seal("Buy milk 🥛")).not.toBe(sealed);
		expect(cipher.open(sealed)).toBe("Buy milk 🥛");
		const other = new TextCipher(RecoveryKey.generate(random), random);
		expect(other.open(sealed)).toBe(sealed);
		expect(other.keyId).not.toBe(cipher.keyId);
	});

	it("leaves empty, plain and tampered text as it is", () => {
		expect(cipher.seal("")).toBe("");
		expect(cipher.open("Plain")).toBe("Plain");
		const tampered = `${cipher.seal("x").slice(0, -2)}AA`;
		expect(cipher.open(tampered)).toBe(tampered);
	});

	it("recognizes its own check", () => {
		expect(cipher.opens(cipher.check())).toBe(true);
		expect(cipher.opens(cipher.seal("other"))).toBe(false);
	});
});

describe("RecoveryKey", () => {
	it("round-trips through a form that is easy to copy", () => {
		for (let attempt = 0; attempt < 50; attempt += 1) {
			const key = RecoveryKey.generate(random);
			const text = RecoveryKey.format(key);
			expect(text).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){12}[0-9A-HJKMNP-TV-Z]{4}$/);
			expect(RecoveryKey.parse(text)).toEqual(key);
			expect(RecoveryKey.parse(` ${text.toLowerCase().replaceAll("-", " ")} `)).toEqual(key);
		}
	});

	it("forgives letters mistaken for digits and refuses anything else", () => {
		const zeros = RecoveryKey.format(new Uint8Array(32));
		expect(RecoveryKey.parse(zeros.replaceAll("0", "o"))).toEqual(new Uint8Array(32));
		const ones = RecoveryKey.format(new Uint8Array(32).fill(8));
		expect(RecoveryKey.parse(ones.replaceAll("1", "l"))).toEqual(new Uint8Array(32).fill(8));
		expect(RecoveryKey.parse("short")).toBeNull();
		expect(RecoveryKey.parse(`U${zeros.slice(1)}`)).toBeNull();
		expect(RecoveryKey.parse(`${zeros.slice(0, -1)}1`)).toBeNull();
	});
});

describe("secure random", () => {
	it("uses the platform's cryptographic source, or admits there is none", () => {
		vi.stubGlobal("crypto", { getRandomValues: (array: Uint8Array) => array.fill(3) });
		expect([...createSecureRandom()!.bytes(3)]).toEqual([3, 3, 3]);
		vi.stubGlobal("crypto", undefined);
		expect(createSecureRandom()).toBeNull();
	});

	it("comes from expo-crypto on phones", () => {
		expect([...iosRandom()!.bytes(2)]).toEqual([5, 5]);
		expect([...androidRandom()!.bytes(2)]).toEqual([5, 5]);
	});

	it("comes from a native module on desktops", () => {
		expect(macRandom()).toBeNull();
		expect(windowsRandom()).toBeNull();
		expect(DesktopRandom.from({ AnotherToDoRandom: undefined })).toBeNull();
		const module = { bytes: (count: number) => Array.from({ length: count }, () => 9) };
		expect([...DesktopRandom.from({ AnotherToDoRandom: module })!.bytes(2)]).toEqual([9, 9]);
		expect(() => new DesktopRandom({ bytes: () => [] }).bytes(1)).toThrow("random bytes");
	});
});

describe("EncryptionService", () => {
	it("is silent where the server has no encryption", async () => {
		const { encryption, gateway } = service({ available: false });
		await encryption.prepare();
		await encryption.refresh();
		expect(encryption.get().phase).toBe("unavailable");
		expect(gateway.calls).toEqual([]);
		expect([encryption.seal("a"), encryption.open("b")]).toEqual(["a", "b"]);
	});

	it("turns on with a new key, rewrites everything and shows the recovery key", async () => {
		const { encryption, gateway, data, tokens } = service();
		await encryption.refresh();
		expect(encryption.get().phase).toBe("off");
		expect(encryption.recoveryKey()).toBeNull();
		expect(await encryption.enable()).toBe(true);
		expect(encryption.get()).toEqual({ phase: "on", busy: false, error: null });
		expect(data.rewrite).toHaveBeenCalledTimes(1);
		expect(data.synchronize).toHaveBeenCalledTimes(2);
		expect(gateway.current.enabled).toBe(true);
		expect(await tokens.get(ENCRYPTION_KEY)).not.toBeNull();
		expect(encryption.open(encryption.seal("secret"))).toBe("secret");
		expect(RecoveryKey.parse(encryption.recoveryKey()!)).not.toBeNull();
	});

	it("locks a device without the key until it is entered", async () => {
		const first = service();
		await first.encryption.enable();
		const key = first.encryption.recoveryKey()!;
		const second = service();
		second.gateway.current = first.gateway.current;
		await expect(second.encryption.prepare()).rejects.toBeInstanceOf(EncryptionLockedError);
		expect(second.encryption.get().phase).toBe("locked");
		expect(() => second.encryption.seal("x")).toThrow(EncryptionLockedError);
		expect(await second.encryption.unlock("nonsense")).toBe(false);
		expect(await second.encryption.unlock(RecoveryKey.format(new Uint8Array(32)))).toBe(false);
		expect(second.encryption.get().error).toEqual({ key: "encryption.wrongKey" });
		expect(await second.encryption.unlock(key)).toBe(true);
		expect(second.encryption.get().phase).toBe("on");
		const third = new EncryptionService(second.gateway, second.tokens, null, true);
		await third.prepare();
		expect(third.get().phase).toBe("on");
		expect(third.canEncrypt).toBe(false);
		expect(third.open(first.encryption.seal("shared"))).toBe("shared");
		expect(() => third.seal("x")).toThrow("secure random");
	});

	it("rejects a key when encryption is off or has no check", async () => {
		const { encryption, gateway } = service();
		const key = RecoveryKey.format(new Uint8Array(32));
		expect(await encryption.unlock(key)).toBe(false);
		const cipher = new TextCipher(new Uint8Array(32), random);
		gateway.current = { enabled: true, keyId: cipher.keyId, check: null };
		expect(await encryption.unlock(key)).toBe(false);
	});

	it("turns off, rewriting everything in the clear", async () => {
		const { encryption, gateway, data } = service();
		await encryption.enable();
		const sealed = encryption.seal("old");
		expect(await encryption.disable()).toBe(true);
		expect(encryption.get().phase).toBe("off");
		expect(gateway.current.enabled).toBe(false);
		expect(data.rewrite).toHaveBeenCalledTimes(2);
		expect([encryption.seal("new"), encryption.open(sealed)]).toEqual(["new", "old"]);
	});

	it.each([
		[new ApiError(409, "Remove attached files first"), { message: "Remove attached files first" }],
		[new NetworkError(), { key: "encryption.unreachable" }],
	])("explains why it could not change", async (failure, expected) => {
		const { encryption, gateway } = service();
		gateway.failure = failure;
		expect(await encryption.enable()).toBe(false);
		expect(encryption.get()).toMatchObject({ busy: false, error: expected });
		await encryption.refresh();
	});

	it("waits for queued changes to sync first", async () => {
		const { encryption, data, gateway } = service();
		data.synchronize.mockResolvedValue(false);
		expect(await encryption.enable()).toBe(false);
		expect(await encryption.disable()).toBe(false);
		expect(encryption.get().error).toEqual({ key: "encryption.pending" });
		expect(gateway.calls).toEqual([]);
	});
});

describe("HttpEncryptionGateway", () => {
	it("calls the server's encryption route", async () => {
		const calls: string[] = [];
		const gateway = new HttpEncryptionGateway(
			new AuthorizedHttp(
				"https://api.test",
				{ getAccessToken: async () => "t" },
				async (url, init) => {
					calls.push(`${init!.method} ${url} ${init!.body ?? ""}`.trim());
					return init!.method === "DELETE"
						? new Response(null, { status: 204 })
						: new Response(JSON.stringify({ enabled: false, keyId: null, check: null }));
				},
			),
		);
		expect((await gateway.status()).enabled).toBe(false);
		await gateway.enable("k", "c");
		await gateway.disable();
		expect(calls).toEqual([
			"GET https://api.test/encryption",
			'PUT https://api.test/encryption {"keyId":"k","check":"c"}',
			"DELETE https://api.test/encryption",
		]);
	});
});

describe("EncryptedProvider", () => {
	async function setup() {
		const parts = service();
		await parts.encryption.enable();
		const server = new InMemoryTodoProvider();
		return { ...parts, server, provider: new EncryptedProvider(server, parts.encryption) };
	}

	it("seals every text on the way out and opens it on the way back", async () => {
		const { provider, server } = await setup();
		await provider.groups.create({ id: "g", name: "Group", createdAt: "x" });
		await provider.lists.create({ id: "l", name: "List", createdAt: "x" });
		await provider.tasks.create(
			taskData({
				id: "t",
				title: "Title",
				note: "Note",
				steps: [{ id: "s", title: "Step", completed: false }],
			}),
		);
		const stored = JSON.stringify([server.storedGroups, server.storedLists, server.storedTasks]);
		for (const secret of ["Group", "List", "Title", "Note", "Step"]) {
			expect(stored).not.toContain(`"${secret}"`);
		}
		expect((await provider.groups.all())[0]!.name).toBe("Group");
		expect((await provider.lists.all())[0]!.name).toBe("List");
		expect((await provider.tasks.all())[0]).toMatchObject({
			title: "Title",
			note: "Note",
			steps: [{ title: "Step" }],
		});
		await provider.groups.rename("g", "Group two");
		await provider.lists.rename("l", "List two");
		await provider.tasks.update("t", { title: "Two", completed: true });
		await provider.tasks.update("t", {
			note: "More",
			steps: [{ id: "s", title: "Step two", completed: true }],
		});
		expect(JSON.stringify([server.storedLists, server.storedTasks])).not.toContain("two");
		expect((await provider.tasks.all())[0]).toMatchObject({ title: "Two", note: "More" });
	});

	it("passes everything else straight through", async () => {
		const { provider, server } = await setup();
		await provider.lists.create({ id: "l", name: "List", createdAt: "x" });
		await provider.groups.create({ id: "g", name: "Group", createdAt: "x" });
		await provider.lists.move("l", 4);
		await provider.lists.setGroup("l", "g");
		await provider.lists.link("l", { p: "x" });
		await provider.viewSettings.put({ id: "l", sort: null, hideCompleted: true, theme: null });
		expect(server.storedLists[0]).toMatchObject({ position: 4, groupId: "g" });
		expect(await provider.viewSettings.all()).toHaveLength(1);
		await provider.tasks.create(taskData({ id: "t" }));
		await provider.tasks.delete("t");
		await provider.lists.delete("l");
		await provider.groups.delete("g");
		expect([server.storedTasks, server.storedLists, server.storedGroups]).toEqual([[], [], []]);
		await provider.prepare();
	});

	it.each([
		[new NetworkError(), "offline"],
		[new ApiError(500, "broken"), "offline"],
		[new ApiError(401, "expired"), "unauthorized"],
	])("reports %s as a sync outcome", async (failure, outcome) => {
		const { provider, gateway } = await setup();
		gateway.failure = failure;
		const database = new LocalDatabase(new MemoryKeyValueStore());
		expect((await new SyncEngine(database, provider).sync()).outcome).toBe(outcome);
	});

	it("holds changes back while the device is locked", async () => {
		const { provider, gateway } = await setup();
		gateway.current = { enabled: true, keyId: "other", check: "atd1.other.x" };
		const database = new LocalDatabase(new MemoryKeyValueStore());
		await database.apply((snapshot) => ({
			...snapshot,
			outbox: [{ kind: "createTask", opId: "o", task: new Task(taskData({ id: "t" })).data }],
		}));
		expect(await new SyncEngine(database, provider).sync()).toEqual({
			outcome: "locked",
			rejected: 0,
		});
		expect(database.get().outbox).toHaveLength(1);
	});
});

describe("encryption in the app", () => {
	it("rewrites local content and reports whether everything synced", async () => {
		const { container } = createTestContainer(undefined, undefined, { encryption: true });
		container.store.addList("List");
		container.store.addGroup("Group");
		container.store.addTask("Task");
		await container.database.apply((snapshot) => ({ ...snapshot, outbox: [] }));
		container.store.rewriteContent();
		expect(container.database.get().outbox.map((operation) => operation.kind)).toEqual([
			"renameGroup",
			"renameList",
			"updateTask",
		]);
	});

	it("is wired to syncing and secure random by default", async () => {
		const container = createContainer(
			{ ...TEST_CONFIG, encryption: true },
			{ platform: "web", encryptionGateway: new FakeEncryptionGateway() },
		);
		expect(container.encryption.canEncrypt).toBe(true);
		expect(await container.encryption.enable()).toBe(true);
		const without = createContainer(TEST_CONFIG, { platform: "web", secureRandom: null });
		expect(without.encryption.canEncrypt).toBe(false);
	});
});

describe("a locked write", () => {
	it("is kept to be sent again", async () => {
		const provider = new AnotherToDoProvider(
			new AuthorizedHttp(
				"https://api.test",
				{ getAccessToken: async () => "t" },
				async () => new Response(JSON.stringify({ error: "locked" }), { status: 423 }),
			),
			false,
		);
		await expect(provider.lists.rename("l", "Plain")).rejects.toBeInstanceOf(
			ProviderUnavailableError,
		);
	});
});
