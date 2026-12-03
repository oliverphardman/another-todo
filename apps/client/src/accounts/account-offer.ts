import type { AuthenticationService } from "../auth/authentication-service";
import { Observable } from "../state/observable";
import type { KeyValueStore } from "../storage/key-value-store";
import type { AccountLinking } from "./account-linking";
import { IdentityAccount } from "./identity-account";
import type { OAuthKind } from "./oauth-kind";

export const OFFER_DECISIONS: Readonly<Record<OAuthKind, string>> = {
	microsoft: "atd.msPrefs",
	google: "atd.googlePrefs",
};

export class AccountOffer extends Observable<OAuthKind | null> {
	constructor(
		private readonly auth: AuthenticationService,
		private readonly linking: AccountLinking,
		private readonly data: KeyValueStore,
	) {
		super(null);
	}

	watch(): () => void {
		void this.consider();
		return this.auth.subscribe(() => void this.consider());
	}

	async accept(kind: OAuthKind): Promise<void> {
		this.set(null);
		if ((await this.linking.link({ kind })) === "done") {
			await this.data.set(OFFER_DECISIONS[kind], "enabled");
		}
	}

	async decline(kind: OAuthKind): Promise<void> {
		this.set(null);
		await this.data.set(OFFER_DECISIONS[kind], "declined");
	}

	private async consider(): Promise<void> {
		this.set(await this.eligible());
	}

	private async eligible(): Promise<OAuthKind | null> {
		if (this.auth.get() !== "signedIn") {
			return null;
		}
		const kind = IdentityAccount.kindOf(await this.auth.getAccessToken());
		return kind !== null &&
			this.linking.available(kind) &&
			(await this.data.get(OFFER_DECISIONS[kind])) === null &&
			!(await this.linking.holds(kind))
			? kind
			: null;
	}
}
