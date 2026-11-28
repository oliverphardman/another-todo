import type { LinkStore, Links } from "../../src/mirror/link-store";
import { NO_LINKS } from "../../src/mirror/link-store";
import type { Clock, Fetcher } from "../../src/ports";
import { ProviderFactory } from "../../src/providers/provider-factory";
import type { ProviderCredentials } from "../../src/providers/provider-credentials";
import type { NewRemoteTask, TodoProvider } from "../../src/todo-provider";

export class FixedClock implements Clock {
	constructor(public time = new Date("2026-11-19T10:00:00.000Z")) {}

	now(): Date {
		return this.time;
	}
}

export class MemoryLinkStore implements LinkStore {
	private saved: { providerId: string; links: Links } | null = null;

	async load(providerId: string): Promise<Links> {
		return this.saved?.providerId === providerId ? this.saved.links : NO_LINKS;
	}

	async save(providerId: string, links: Links): Promise<void> {
		this.saved = { providerId, links };
	}

	async clear(): Promise<void> {
		this.saved = null;
	}
}

export const newTask = (changes: Partial<NewRemoteTask> = {}): NewRemoteTask => ({
	listId: null,
	title: "Task",
	completed: false,
	importance: "normal",
	dueDay: null,
	note: "",
	steps: [],
	...changes,
});

const tokens = { accessToken: "access", refreshToken: "refresh", expiresAt: 4_000_000_000_000 };

export const credentials: Readonly<Record<ProviderCredentials["kind"], ProviderCredentials>> = {
	microsoft: { kind: "microsoft", clientId: "client", tokens },
	google: { kind: "google", clientId: "client", tokens },
	todoist: { kind: "todoist", token: "api-token" },
};

export function provider(
	kind: ProviderCredentials["kind"],
	fetcher: Fetcher,
	clock: Clock = new FixedClock(),
): TodoProvider {
	return new ProviderFactory(clock, fetcher).create(credentials[kind], async () => undefined);
}
