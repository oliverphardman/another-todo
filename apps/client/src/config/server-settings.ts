import type { KeyValueStore } from "../storage/key-value-store";
import { DEVICE } from "./app-config";

const SERVER_KEY = "atd.serverUrl";
const OWNER_KEY = "atd.dataServer";

export class InvalidServerUrlError extends Error {}

export interface OwnedData {
	discard(): Promise<void>;
	upload(): Promise<void>;
}

export class ServerSettings {
	constructor(
		private readonly store: KeyValueStore,
		readonly enforcedUrl: string | null,
		private readonly data: OwnedData,
	) {}

	get enforced(): boolean {
		return this.enforcedUrl !== null;
	}

	async current(): Promise<string | null> {
		return this.enforcedUrl ?? (await this.store.get(SERVER_KEY));
	}

	async choose(input: string): Promise<string> {
		const url = ServerSettings.normalize(input);
		await this.store.set(SERVER_KEY, url);
		return url;
	}

	async chooseDevice(): Promise<void> {
		await this.store.set(SERVER_KEY, DEVICE);
	}

	async forget(): Promise<void> {
		await this.store.remove(SERVER_KEY);
	}

	async logOut(): Promise<void> {
		await this.forget();
		await this.data.discard();
		await this.store.set(OWNER_KEY, "");
	}

	async claim(url: string): Promise<void> {
		const owner = await this.store.get(OWNER_KEY);
		if (owner === DEVICE && url !== DEVICE) {
			await this.data.upload();
			return;
		}
		if (owner !== null && owner !== url) {
			await this.data.discard();
		}
		await this.store.set(OWNER_KEY, url);
	}

	async uploaded(url: string): Promise<void> {
		if ((await this.store.get(OWNER_KEY)) === DEVICE) {
			await this.store.set(OWNER_KEY, url);
		}
	}

	static normalize(input: string): string {
		const text = input.trim();
		const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
		try {
			const url = new URL(candidate);
			if (url.protocol !== "https:" && url.protocol !== "http:") {
				throw new InvalidServerUrlError(input);
			}
			return `${url.origin}${url.pathname}`.replace(/\/+$/, "");
		} catch {
			throw new InvalidServerUrlError(input);
		}
	}
}
