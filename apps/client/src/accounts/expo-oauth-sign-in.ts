import type { OAuthTokens } from "@atd/core";
import * as AuthSession from "expo-auth-session";
import type { Clock } from "../domain/ports";
import type { OAuthSignIn, OAuthSignInRequest } from "./oauth-sign-in";

export class ExpoOAuthSignIn implements OAuthSignIn {
	constructor(
		private readonly scheme: string,
		private readonly clock: Clock,
	) {}

	async authorize(request: OAuthSignInRequest): Promise<OAuthTokens | null> {
		const discovery = {
			authorizationEndpoint: request.authorization,
			tokenEndpoint: request.token,
		};
		const redirectUri = AuthSession.makeRedirectUri({
			scheme: this.scheme,
			path: request.redirectPath,
		});
		const prompt = new AuthSession.AuthRequest({
			clientId: request.clientId,
			redirectUri,
			scopes: [...request.scopes],
			usePKCE: true,
			responseType: AuthSession.ResponseType.Code,
			extraParams: { ...request.parameters },
		});
		const result = await prompt.promptAsync(discovery);
		if (result.type !== "success") {
			return null;
		}
		const response = await AuthSession.exchangeCodeAsync(
			{
				clientId: request.clientId,
				clientSecret: request.clientSecret,
				code: result.params.code!,
				redirectUri,
				extraParams: { code_verifier: prompt.codeVerifier! },
			},
			discovery,
		);
		return {
			accessToken: response.accessToken,
			refreshToken: response.refreshToken ?? null,
			expiresAt: this.clock.now().getTime() + (response.expiresIn ?? 3600) * 1000,
		};
	}
}
