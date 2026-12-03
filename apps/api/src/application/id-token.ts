export type IdentityClaims = Readonly<Record<string, unknown>>;

export class IdToken {
	static claims(token: string | null | undefined): IdentityClaims {
		try {
			const claims = JSON.parse(
				Buffer.from(token!.split(".")[1]!, "base64url").toString(),
			) as unknown;
			return typeof claims === "object" && claims !== null ? (claims as IdentityClaims) : {};
		} catch {
			return {};
		}
	}

	static text(claim: unknown): string | null {
		return typeof claim === "string" && claim !== "" ? claim : null;
	}
}
