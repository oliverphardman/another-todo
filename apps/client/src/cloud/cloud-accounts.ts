import type { SyncDirection, ProviderCredentials, IdGenerator } from "@atd/core";
import type { ServerAuthorization } from "../accounts/server-sign-in";
import { ApiError } from "../api/errors";
import type { AuthStatus } from "../auth/authentication-service";
import type { LocalizedText } from "../i18n/i18n";
import { Observable } from "../state/observable";
import type { CloudAccount, CloudAccountGateway, ExpectedAccount } from "./cloud-account-gateway";

export interface CloudAccountsState {
	readonly accounts: readonly CloudAccount[];
	readonly expected: readonly ExpectedAccount[];
	readonly busy: boolean;
	readonly error: LocalizedText | null;
}

const EMPTY: CloudAccountsState = { accounts: [], expected: [], busy: false, error: null };

export class CloudAccounts extends Observable<CloudAccountsState> {
	private unsubscribe: (() => void) | null = null;

	constructor(
		private readonly gateway: CloudAccountGateway,
		private readonly auth: Observable<AuthStatus>,
		private readonly ids: IdGenerator,
		private readonly refreshData: () => Promise<void>,
		readonly available: boolean,
	) {
		super(EMPTY);
	}

	start(): void {
		this.stop();
		this.unsubscribe = this.auth.subscribe(() => {
			if (this.auth.get() === "signedOut") {
				this.set(EMPTY);
			} else {
				void this.refresh();
			}
		});
		void this.refresh();
	}

	stop(): void {
		this.unsubscribe?.();
		this.unsubscribe = null;
	}

	async refresh(): Promise<void> {
		if (this.available && this.auth.get() === "signedIn") {
			await this.attempt(async () => undefined);
		}
	}

	connect(
		credentials: ProviderCredentials,
		direction: SyncDirection,
		id: string = this.ids.next(),
	): Promise<boolean> {
		return this.attempt(() => this.gateway.connect(id, credentials, direction));
	}

	async authorize(
		authorization: ServerAuthorization,
		direction: SyncDirection,
		id: string = this.ids.next(),
	): Promise<CloudAccount | null> {
		const connected: CloudAccount[] = [];
		await this.attempt(async () => {
			connected.push(await this.gateway.authorize(id, authorization, direction));
		});
		return connected[0] ?? null;
	}

	change(id: string, direction: Partial<SyncDirection>): Promise<boolean> {
		return this.attempt(() => this.gateway.change(id, direction));
	}

	disconnect(id: string): Promise<boolean> {
		return this.attempt(() => this.gateway.disconnect(id));
	}

	async syncNow(): Promise<void> {
		this.set({ ...this.get(), busy: true, error: null });
		try {
			const listing = await this.gateway.sync();
			this.set({ ...listing, busy: false, error: null });
			await this.refreshData();
		} catch (error) {
			this.fail(error);
		}
	}

	private async attempt(change: () => Promise<unknown>): Promise<boolean> {
		this.set({ ...this.get(), busy: true, error: null });
		try {
			await change();
			this.set({ ...(await this.gateway.list()), busy: false, error: null });
			return true;
		} catch (error) {
			this.fail(error);
			return false;
		}
	}

	private fail(error: unknown): void {
		this.set({
			...this.get(),
			busy: false,
			error: error instanceof ApiError ? { message: error.message } : { key: "cloud.unreachable" },
		});
	}
}
