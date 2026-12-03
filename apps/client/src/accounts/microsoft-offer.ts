import type { AuthenticationService } from "../auth/authentication-service";
import { Observable } from "../state/observable";
import type { KeyValueStore } from "../storage/key-value-store";
import type { AccountRegistry } from "./account-registry";
import type { AccountLinking } from "./account-linking";
import { MicrosoftIdentity } from "./microsoft-identity";

const DECISION_KEY = "atd.msPrefs";

export class MicrosoftOffer extends Observable<boolean> {
	constructor(
		private readonly auth: AuthenticationService,
		private readonly registry: AccountRegistry,
		private readonly linking: AccountLinking,
		private readonly data: KeyValueStore,
	) {
		super(false);
	}

	watch(): () => void {
		void this.consider();
		return this.auth.subscribe(() => void this.consider());
	}

	async accept(): Promise<void> {
		this.set(false);
		if ((await this.linking.link({ kind: "microsoft", place: "device" })) === "done") {
			await this.data.set(DECISION_KEY, "enabled");
		}
	}

	async decline(): Promise<void> {
		this.set(false);
		await this.data.set(DECISION_KEY, "declined");
	}

	private async consider(): Promise<void> {
		this.set(await this.eligible());
	}

	private async eligible(): Promise<boolean> {
		return (
			this.auth.get() === "signedIn" &&
			this.linking.available("microsoft") &&
			!this.registry.get().some((account) => account.kind === "microsoft") &&
			(await this.data.get(DECISION_KEY)) === null &&
			MicrosoftIdentity.isMicrosoftAccount(await this.auth.getAccessToken()) &&
			!(await this.linking.serverHolds("microsoft"))
		);
	}
}
