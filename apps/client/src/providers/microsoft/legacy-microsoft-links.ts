import type { KeyValueStore } from "../../storage/key-value-store";
import type { EarlierLinks, Links } from "../../sync/link-ledger";
import { MicrosoftTaskId } from "./microsoft-task-id";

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
					local === null ? [] : [[id, { local, base: name }]],
				),
			),
			tasks: Object.fromEntries(
				Object.entries(tasks).map(([id, { list, local, base }]) => [
					new MicrosoftTaskId(list, id).toString(),
					{
						local,
						list: lists[list]?.local === null ? null : list,
						base: LegacyMicrosoftLinks.snapshot(base),
					},
				]),
			),
		};
	}

	private static snapshot(base: string): string {
		const values = JSON.parse(base) as unknown[];
		values[IMPORTANT] = values[IMPORTANT] === true ? "high" : "normal";
		return JSON.stringify(values);
	}
}
