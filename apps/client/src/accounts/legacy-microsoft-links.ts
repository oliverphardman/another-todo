import { ListTaskId, ProviderIds, type Links } from "@atd/core";
import type { KeyValueStore } from "../storage/key-value-store";
import type { EarlierLinks } from "./link-ledger";

interface LegacyLinks {
	readonly lists?: Readonly<Record<string, { local: string | null; name: string }>>;
	readonly tasks?: Readonly<Record<string, { list: string; local: string; base: string }>>;
}

const KEY = "atd.msLinks";
const IMPORTANT = 2;

export class LegacyMicrosoftLinks implements EarlierLinks {
	constructor(private readonly storage: KeyValueStore) {}

	async load(): Promise<Links | null> {
		const stored = await this.storage.get(KEY);
		if (stored === null) {
			return null;
		}
		try {
			return LegacyMicrosoftLinks.convert(JSON.parse(stored) as LegacyLinks);
		} catch {
			return null;
		}
	}

	clear(): Promise<void> {
		return this.storage.remove(KEY);
	}

	private static convert({ lists = {}, tasks = {} }: LegacyLinks): Links {
		return {
			lists: Object.fromEntries(
				Object.entries(lists).flatMap(([id, { local, name }]) =>
					local === null ? [] : [[id, { local, base: name, mine: name }]],
				),
			),
			tasks: Object.fromEntries(
				Object.entries(tasks).map(([id, { list, local, base }]) => {
					const agreed = LegacyMicrosoftLinks.digest(base);
					return [
						new ListTaskId(list, id).toString(),
						{
							local,
							list: lists[list]?.local === null ? null : list,
							base: agreed,
							mine: agreed,
						},
					];
				}),
			),
		};
	}

	private static digest(base: string): string {
		const values = JSON.parse(base) as unknown[];
		values[IMPORTANT] = values[IMPORTANT] === true ? "high" : "normal";
		return ProviderIds.digest(JSON.stringify(values));
	}
}
