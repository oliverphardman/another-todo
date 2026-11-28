import { NO_LINKS, type LinkStore, type Links } from "@atd/core";
import type { KeyValueStore } from "../storage/key-value-store";

export interface EarlierLinks {
	load(): Promise<Links | null>;
	clear(): Promise<void>;
}

type StoredLinks = Partial<Links> & { readonly providerId?: string };

export class LinkLedger implements LinkStore {
	constructor(
		private readonly storage: KeyValueStore,
		private readonly key: string,
		private readonly earlier?: EarlierLinks,
	) {}

	async load(providerId: string): Promise<Links> {
		const stored = await this.storage.get(this.key);
		if (stored === null) {
			return (await this.earlier?.load()) ?? NO_LINKS;
		}
		try {
			const parsed = JSON.parse(stored) as StoredLinks;
			return parsed.providerId === providerId
				? { lists: parsed.lists ?? {}, tasks: parsed.tasks ?? {} }
				: NO_LINKS;
		} catch {
			return NO_LINKS;
		}
	}

	save(providerId: string, links: Links): Promise<void> {
		return this.storage.set(this.key, JSON.stringify({ providerId, ...links }));
	}

	async clear(): Promise<void> {
		await this.storage.remove(this.key);
		await this.earlier?.clear();
	}
}
