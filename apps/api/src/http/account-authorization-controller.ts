import { Router, type Request } from "express";
import type { AccountAuthorization } from "../application/account-authorization";
import { RouteSupport } from "./route-support";

export class AccountAuthorizationController {
	constructor(private readonly authorization: AccountAuthorization) {}

	router(): Router {
		const router = Router();
		router.get(
			"/auth/accounts/:kind/start",
			RouteSupport.wrap(async (request, response) => {
				response.redirect(
					this.authorization.start(
						request.params.kind!,
						AccountAuthorizationController.query(request, "redirect_uri"),
						AccountAuthorizationController.query(request, "code_challenge"),
						AccountAuthorizationController.query(request, "login_hint"),
					),
				);
			}),
		);
		router.get(
			"/auth/accounts/:kind/callback",
			RouteSupport.wrap(async (request, response) => {
				response.redirect(
					this.authorization.returnTo(
						request.params.kind!,
						AccountAuthorizationController.query(request, "state"),
						AccountAuthorizationController.query(request, "code"),
					),
				);
			}),
		);
		return router;
	}

	private static query(request: Request, name: string): string {
		return String(request.query[name] ?? "");
	}
}
