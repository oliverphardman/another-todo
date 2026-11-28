import { AccountKeys, ACCOUNTS_KEY } from "../accounts/account-keys";
import { AccountRegistry } from "../accounts/account-registry";
import type { KeyValueStore } from "./key-value-store";

const DATA_KEYS = ["atd.snapshot", "atd.paneWidths", "atd.msLinks", "atd.msPrefs", ACCOUNTS_KEY];
const TOKEN_KEYS = ["atd.tokens", "atd.msTokens"];

export class LocalData {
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
