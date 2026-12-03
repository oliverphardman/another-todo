import type { ProviderKind } from "@atd/core";
import type { AccountHome, LinkOutcome } from "./account-home";
import type { AccountSignIn } from "./account-sign-in";
import type { ServerAccountHome } from "./server-account-home";
import type { ServerSignIn } from "./server-sign-in";

export interface LinkRequest {
	readonly kind: ProviderKind;
	readonly accountId?: string;
	readonly upn?: string;
}

export interface AccountLinker {
	available(kind: ProviderKind): boolean;
	link(request: LinkRequest, secret?: string): Promise<LinkOutcome>;
}

export class DeviceLinker implements AccountLinker {
	constructor(
		private readonly signIns: Pick<AccountSignIn, "available" | "signIn">,
		private readonly home: Pick<AccountHome, "accepts" | "keep">,
	) {}

	available(kind: ProviderKind): boolean {
		return this.signIns.available(kind) && this.home.accepts(kind);
	}

	async link({ kind, accountId }: LinkRequest, secret?: string): Promise<LinkOutcome> {
		const signedIn = await this.signIns.signIn(kind, secret);
		return signedIn === null ? "failed" : this.home.keep(signedIn, accountId);
	}
}

export class ServerLinker implements AccountLinker {
	constructor(
		private readonly signIn: Pick<ServerSignIn, "offers" | "authorize">,
		private readonly home: Pick<ServerAccountHome, "adopt">,
	) {}

	available(kind: ProviderKind): boolean {
		return this.signIn.offers(kind);
	}

	async link({ kind, accountId, upn }: LinkRequest): Promise<LinkOutcome> {
		if (!this.signIn.offers(kind)) {
			return "failed";
		}
		try {
			const authorization = await this.signIn.authorize(kind, upn);
			return authorization === null ? "failed" : await this.home.adopt(authorization, accountId);
		} catch {
			return "failed";
		}
	}
}
