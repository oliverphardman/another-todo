import { Router } from "express";

// The scopes the app client allows (infra/main.tf). Without this list clients ask
// for every scope the issuer offers, and Cognito refuses the sign-in.
const SCOPES = ["openid", "email", "profile"];

export class DiscoveryController {
	constructor(
		private readonly issuer: string,
		private readonly publicUrl: string,
	) {}

	router(): Router {
		const router = Router();
		router.get("/.well-known/oauth-protected-resource", (_request, response) => {
			response.json({
				resource: `${this.publicUrl}/mcp`,
				authorization_servers: [this.issuer],
				bearer_methods_supported: ["header"],
				scopes_supported: SCOPES,
			});
		});
		return router;
	}
}
