import type { OAuthTokens } from "@atd/core";
import { DesktopOAuthFlow, type DesktopOAuthDependencies } from "../auth/desktop-oauth-flow";
import type { Clock } from "../domain/ports";
import type { OAuthSignIn, OAuthSignInRequest } from "./oauth-sign-in";

export class DesktopOAuthSignIn implements OAuthSignIn {
	constructor(
		private readonly scheme: string,
		private readonly clock: Clock,
		private readonly dependencies: Partial<DesktopOAuthDependencies> = {},
	) {}

	async authorize(request: OAuthSignInRequest): Promise<OAuthTokens | null> {
		const flow = new DesktopOAuthFlow(
			{
				authorizeUrl: request.authorization,
				tokenUrl: request.token,
				clientId: request.clientId,
				clientSecret: request.clientSecret,
				redirectUri: `${this.scheme}://${request.redirectPath}`,
			},
			this.dependencies,
		);
		const response = await flow.authorize({
			scope: request.scopes.join(" "),
			...request.parameters,
		});
		return response === null
			? null
			: {
					accessToken: response.access_token,
					refreshToken: response.refresh_token ?? null,
					expiresAt: this.clock.now().getTime() + (response.expires_in ?? 3600) * 1000,
				};
	}
}
