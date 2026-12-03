import type { ProviderKind } from "@atd/core";
import type { AccountHome, LinkOutcome } from "./account-home";
import type { AccountSignIn } from "./account-sign-in";

export interface LinkRequest {
	readonly kind: ProviderKind;
	readonly accountId?: string;
}

export class AccountLinking {
	constructor(
		private readonly signIns: Pick<AccountSignIn, "available" | "signIn">,
		private readonly home: AccountHome,
	) {}

	available(kind: ProviderKind): boolean {
		return this.signIns.available(kind) && this.home.accepts(kind);
	}

	holds(kind: ProviderKind): Promise<boolean> {
		return this.home.holds(kind);
	}

	async link({ kind, accountId }: LinkRequest, secret?: string): Promise<LinkOutcome> {
		const signedIn = await this.signIns.signIn(kind, secret);
		return signedIn === null ? "failed" : this.home.keep(signedIn, accountId);
	}
}
