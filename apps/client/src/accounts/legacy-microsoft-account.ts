import { CredentialsReader, type ProviderCredentials } from "@atd/core";
import type { AppSettings } from "../state/app-settings";
import type { KeyValueStore } from "../storage/key-value-store";
import type { Account } from "./account";
import type { EarlierAccounts } from "./account-registry";

export const LEGACY_ACCOUNT_ID = "microsoft";

export class LegacyMicrosoftAccount implements EarlierAccounts {
	constructor(
		private readonly data: KeyValueStore,
		private readonly tokens: KeyValueStore,
		private readonly settings: AppSettings,
		private readonly clientId: string,
	) {}

	async adopt(): Promise<readonly [Account, ProviderCredentials] | null> {
		const stored = await this.tokens.get("atd.msTokens");
		if (stored === null || (await this.data.get("atd.msPrefs")) !== "enabled") {
			return null;
		}
		const credentials = this.read(stored);
		if (credentials === null) {
			return null;
		}
		await this.tokens.remove("atd.msTokens");
		const { receive, send } = this.settings.get().sync;
		return [{ id: LEGACY_ACCOUNT_ID, kind: "microsoft", receive, send }, credentials];
	}

	private read(stored: string): ProviderCredentials | null {
		try {
			return CredentialsReader.read({
				kind: "microsoft",
				clientId: this.clientId,
				tokens: JSON.parse(stored) as unknown,
			});
		} catch {
			return null;
		}
	}
}
