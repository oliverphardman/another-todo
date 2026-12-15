import { AccountKeys, ACCOUNTS_KEY } from "../accounts/account-keys";
import { AccountRegistry } from "../accounts/account-registry";
import { MCP_SETTINGS_KEY, MCP_TOKEN_KEY } from "../mcp/mcp-keys";
import type { Operation } from "../sync/operation";
import type { KeyValueStore } from "./key-value-store";
import { LocalDatabase, type Snapshot } from "./local-database";

type Change = Operation extends infer Each
	? Each extends Operation
		? Omit<Each, "opId" | "sending">
		: never
	: never;

const UPLOAD = "upload-";

const DATA_KEYS = [
	"atd.snapshot",
	"atd.paneWidths",
	"atd.msLinks",
	"atd.msPrefs",
	"atd.googlePrefs",
	ACCOUNTS_KEY,
	MCP_SETTINGS_KEY,
];
const TOKEN_KEYS = ["atd.tokens", "atd.msTokens", MCP_TOKEN_KEY];

export class LocalData {
	static async upload(data: KeyValueStore): Promise<void> {
		const database = new LocalDatabase(data);
		await database.load();
		await database.apply((snapshot) => ({
			...snapshot,
			outbox: [
				...LocalData.creations(snapshot),
				...snapshot.outbox.filter((operation) => !operation.opId.startsWith(UPLOAD)),
			],
		}));
	}

	private static creations({ groups, lists, tasks, settings }: Snapshot): Operation[] {
		const changes: Change[] = [
			...groups.map((group): Change => ({ kind: "createGroup", group })),
			...lists.flatMap((list): Change[] => [
				{ kind: "createList", list },
				...(list.groupId
					? [{ kind: "setListGroup", listId: list.id, groupId: list.groupId } as const]
					: []),
				...(list.position === undefined
					? []
					: [{ kind: "moveList", listId: list.id, position: list.position } as const]),
			]),
			...tasks.map((task): Change => ({ kind: "createTask", task })),
			...settings.map((entry): Change => ({ kind: "putSettings", settings: entry })),
		];
		return changes.map((change, index) => ({ ...change, opId: `${UPLOAD}${index}` }));
	}

	static async discard(data: KeyValueStore, tokens: KeyValueStore): Promise<void> {
		const accounts = AccountRegistry.parse((await data.get(ACCOUNTS_KEY)) ?? "[]");
		await Promise.all([
			...DATA_KEYS.map((key) => data.remove(key)),
			...TOKEN_KEYS.map((key) => tokens.remove(key)),
			...accounts.flatMap(({ id }) => [
				data.remove(AccountKeys.links(id)),
				tokens.remove(AccountKeys.credentials(id)),
			]),
		]);
	}
}
