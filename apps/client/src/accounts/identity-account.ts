import { JwtClaims } from "../auth/jwt-claims";
import { OAUTH_KINDS, type OAuthKind } from "./oauth-kind";

export class IdentityAccount {
	static kindOf(accessToken: string): OAuthKind | null {
		const { username, sub } = JwtClaims.read(accessToken);
		return (
			OAUTH_KINDS.find(
				(kind) =>
					IdentityAccount.startsWith(username, `${kind}_`) ||
					IdentityAccount.startsWith(sub, `${kind}:`),
			) ?? null
		);
	}

	private static startsWith(claim: unknown, prefix: string): boolean {
		return typeof claim === "string" && claim.toLowerCase().startsWith(prefix);
	}
}
