import type { KeyValueStore } from "../storage/key-value-store";

export interface ListLink {
	readonly local: string;
	readonly base: string;
}

export interface TaskLink {
	readonly local: string;
	readonly list: string | null;
	readonly base: string;
}

export interface Links {
	readonly lists: Readonly<Record<string, ListLink>>;
	readonly tasks: Readonly<Record<string, TaskLink>>;
}

export interface EarlierLinks {
	load(): Promise<Links | null>;
	clear(): Promise<void>;
}

export const NO_LINKS: Links = { lists: {}, tasks: {} };

type StoredLinks = Partial<Links> & { readonly providerId?: string };

export class LinkLedger {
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
