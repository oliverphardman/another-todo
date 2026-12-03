import type { ProviderKind, SignedIn } from "@atd/core";
import type { CloudAccounts } from "../cloud/cloud-accounts";
import type { AppSettings } from "../state/app-settings";
import type { AccountRegistry } from "./account-registry";
import type { AccountSync } from "./account-sync";

export type AccountPlace = "device" | "server";

export interface LinkRequest {
	readonly kind: ProviderKind;
	readonly place: AccountPlace;
	readonly accountId?: string;
}

export type LinkOutcome = "done" | "failed" | "onServer" | "otherAccount";

export interface LinkingDependencies {
	readonly accounts: Pick<
		AccountSync,
		"available" | "signIn" | "link" | "reconnect" | "disconnect"
	>;
	readonly registry: Pick<AccountRegistry, "holding">;
	readonly cloud: Pick<CloudAccounts, "get" | "refresh" | "connect">;
	readonly settings: Pick<AppSettings, "get">;
}

export class AccountLinking {
	constructor(private readonly dependencies: LinkingDependencies) {}

	available(kind: ProviderKind): boolean {
		return this.dependencies.accounts.available(kind);
	}

	async serverHolds(kind: ProviderKind): Promise<boolean> {
		return (await this.hosted()).some((account) => account.kind === kind);
	}

	async link(request: LinkRequest, secret?: string): Promise<LinkOutcome> {
		const signedIn = await this.dependencies.accounts.signIn(request.kind, secret);
		if (signedIn === null) {
			return "failed";
		}
		return request.place === "device"
			? this.keepOnDevice(signedIn, request.accountId)
			: this.keepOnServer(signedIn, request.accountId);
	}

	private async keepOnDevice(signedIn: SignedIn, accountId?: string): Promise<LinkOutcome> {
		const { accounts } = this.dependencies;
		if (accountId !== undefined) {
			return (await accounts.reconnect(accountId, signedIn)) ? "done" : "otherAccount";
		}
		if ((await this.hosted()).some((account) => account.providerId === signedIn.providerId)) {
			return "onServer";
		}
		await accounts.link(signedIn);
		return "done";
	}

	private async keepOnServer(
		{ credentials, providerId }: SignedIn,
		accountId?: string,
	): Promise<LinkOutcome> {
		const { accounts, registry, cloud, settings } = this.dependencies;
		const existing = cloud.get().accounts.find((account) => account.id === accountId);
		const connected = await cloud.connect(
			credentials,
			existing ?? settings.get().sync,
			existing?.id,
		);
		const local = registry.holding(providerId);
		if (connected && local !== undefined) {
			await accounts.disconnect(local.id);
		}
		return "done";
	}

	private async hosted() {
		await this.dependencies.cloud.refresh();
		return this.dependencies.cloud.get().accounts;
	}
}
