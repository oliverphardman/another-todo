import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { DataStore } from "../src/application/data-store";
import { Group } from "../src/domain/group";
import { Attachment } from "../src/domain/attachment";
import { ConnectedAccount } from "../src/domain/connected-account";
import { EncryptionProfile } from "../src/domain/encryption-profile";
import { Photo } from "../src/domain/photo";
import { Share } from "../src/domain/share";
import { Task } from "../src/domain/task";
import { TodoList } from "../src/domain/todo-list";
import { ViewSettings } from "../src/domain/view-settings";
import { DynamoDataStore } from "../src/infrastructure/aws/dynamo-data-store";
import { InMemoryDataStore } from "../src/infrastructure/memory/in-memory-data-store";
import { SqliteDataStore } from "../src/infrastructure/local/sqlite-data-store";
import { SqliteDatabase } from "../src/infrastructure/local/sqlite-database";
import { FakeDocumentClient } from "./support/fake-document-client";
import { describeRepositoryContract } from "./support/repository-contract";
import { TEST_TABLES } from "./support/test-api";

const NOW = new Date("2026-01-01T00:00:00Z");

const directories: string[] = [];

afterAll(() => {
	for (const directory of directories) {
		SqliteDatabase.close(directory);
	}
});

const stores: Record<string, () => DataStore> = {
	"in-memory": () => new InMemoryDataStore(),
	DynamoDB: () => new DynamoDataStore(new FakeDocumentClient(2).asClient(), TEST_TABLES),
	SQLite: () => {
		const directory = mkdtempSync(join(tmpdir(), "atd-contract-"));
		directories.push(directory);
		return new SqliteDataStore(SqliteDatabase.in(directory));
	},
};

for (const [provider, create] of Object.entries(stores)) {
	describeRepositoryContract(
		`${provider} tasks`,
		() => create().tasks,
		(owner, id) => Task.create(owner, id, `Task ${id}`, NOW).setDueDate(NOW),
	);
	describeRepositoryContract(
		`${provider} lists`,
		() => create().lists,
		(owner, id) => TodoList.create(owner, id, `List ${id}`, NOW),
	);
	describeRepositoryContract(
		`${provider} groups`,
		() => create().groups,
		(owner, id) => Group.create(owner, id, `Group ${id}`, NOW),
	);
	describeRepositoryContract(
		`${provider} shares`,
		() => create().shares,
		(owner, id) => Share.grant(owner, `list-${id}`, id, `${id}@example.com`, NOW),
	);
	describeRepositoryContract(
		`${provider} photos`,
		() => create().photos,
		(owner, id) =>
			Photo.create(owner, id, { name: "a.png", contentType: "image/png", size: 5 }, NOW),
	);
	describeRepositoryContract(
		`${provider} attachments`,
		() => create().attachments,
		(owner, id) =>
			Attachment.create(
				owner,
				id,
				{ taskId: "t", name: "a.pdf", contentType: "application/pdf", size: 5 },
				NOW,
			),
	);
	describeRepositoryContract(
		`${provider} settings`,
		() => create().settings,
		(owner, id) =>
			ViewSettings.create(
				owner,
				id,
				{ sort: null, sortDescending: false, hideCompleted: true, theme: null },
				NOW,
			),
	);
}

for (const [provider, create] of Object.entries(stores)) {
	describeRepositoryContract(
		`${provider} accounts`,
		() => create().accounts,
		(owner, id) => ConnectedAccount.create(owner, id, "todoist", `sealed-${id}`, NOW),
	);

	describe(`${provider} account owners`, () => {
		it("names everyone with a connected account once", async () => {
			const { accounts } = create();
			expect(await accounts.owners()).toEqual([]);
			for (const [owner, id] of [
				["b", "1"],
				["a", "1"],
				["a", "2"],
				["b", "2"],
				["a", "3"],
			] as const) {
				await accounts.save(ConnectedAccount.create(owner, id, "google", "x", NOW));
			}
			expect(await accounts.owners()).toEqual(["a", "b"]);
		});
	});

	describe(`${provider} sync state contract`, () => {
		const links = {
			providerId: "p",
			links: {
				lists: { r: { local: "l", base: "b", mine: "m" } },
				tasks: { t: { local: "x", list: null, base: "b".repeat(500), mine: "m" } },
			},
		};

		it("keeps each account's links until they are replaced or forgotten", async () => {
			const { syncState } = create();
			expect(await syncState.load("u", "a")).toBeNull();
			await syncState.save("u", "a", links);
			await syncState.save("u", "b", { ...links, providerId: "q" });
			expect(await syncState.load("u", "a")).toEqual(links);
			expect(await syncState.load("other", "a")).toBeNull();
			await syncState.save("u", "a", { providerId: "r", links: { lists: {}, tasks: {} } });
			expect((await syncState.load("u", "a"))!.providerId).toBe("r");
			await syncState.forget("u", "a");
			await syncState.forget("u", "a");
			expect(await syncState.load("u", "a")).toBeNull();
			expect((await syncState.load("u", "b"))!.providerId).toBe("q");
		});

		it("lets one holder at a time lease an owner until it releases or expires", async () => {
			const { syncState } = create();
			const at = (seconds: number) => new Date(NOW.getTime() + seconds * 1000);
			expect(await syncState.lease("u", at(0), at(60))).toBe(true);
			expect(await syncState.lease("u", at(30), at(90))).toBe(false);
			expect(await syncState.lease("v", at(30), at(90))).toBe(true);
			expect(await syncState.lease("u", at(60), at(120))).toBe(true);
			await syncState.release("u");
			expect(await syncState.lease("u", at(61), at(121))).toBe(true);
		});
	});
}

for (const [provider, create] of Object.entries(stores)) {
	describeRepositoryContract(
		`${provider} encryption profiles`,
		() => create().encryption,
		(owner, id) =>
			EncryptionProfile.restore({
				ownerId: owner,
				id,
				keyId: "k",
				check: "atd1.k.abc",
				createdAt: NOW.toISOString(),
			}),
	);
}
