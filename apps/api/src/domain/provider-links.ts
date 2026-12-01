import { ValidationError } from "./errors";

export type ProviderLinksRecord = Readonly<Record<string, string>>;

const PROVIDER_ID = /^[A-Za-z0-9_-]{1,64}$/;
const MAX_LINKS = 20;
const MAX_ID_LENGTH = 1024;

export class ProviderLinks {
	static readonly NONE = new ProviderLinks({});

	private constructor(private readonly links: ProviderLinksRecord) {}

	static restore(record: ProviderLinksRecord | undefined): ProviderLinks {
		return record === undefined ? ProviderLinks.NONE : new ProviderLinks(record);
	}

	get values(): ProviderLinksRecord {
		return this.links;
	}

	merge(value: unknown): ProviderLinks {
		if (typeof value !== "object" || value === null || Array.isArray(value)) {
			throw new ValidationError("providers must be an object");
		}
		const added = Object.entries(value);
		if (!added.every(([provider, id]) => PROVIDER_ID.test(provider) && ProviderLinks.isId(id))) {
			throw new ValidationError("providers must map provider ids to non-empty ids");
		}
		const merged = { ...this.links, ...(Object.fromEntries(added) as ProviderLinksRecord) };
		if (Object.keys(merged).length > MAX_LINKS) {
			throw new ValidationError(`providers may link at most ${MAX_LINKS} providers`);
		}
		return new ProviderLinks(merged);
	}

	toRecord(): { providers?: ProviderLinksRecord } {
		return Object.keys(this.links).length === 0 ? {} : { providers: this.links };
	}

	private static isId(value: unknown): boolean {
		return typeof value === "string" && value.length > 0 && value.length <= MAX_ID_LENGTH;
	}
}
