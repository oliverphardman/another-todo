import { ProviderSignIn, type ProviderFactory, type ProviderKind, type SignedIn } from "@atd/core";
import type { AccountAuthorizers } from "./account-authorizer";

export class AccountSignIn {
	constructor(
		private readonly authorizers: AccountAuthorizers,
		private readonly factory: ProviderFactory,
	) {}

	available(kind: ProviderKind): boolean {
		return this.authorizers.for(kind).available;
	}

	async signIn(kind: ProviderKind, secret?: string): Promise<SignedIn | null> {
		try {
			const credentials = await this.authorizers.for(kind).authorize(secret);
			return credentials === null ? null : await ProviderSignIn.verify(this.factory, credentials);
		} catch {
			return null;
		}
	}
}
