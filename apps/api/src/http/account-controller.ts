import { Router, type Response } from "express";
import type { AccountService } from "../application/account-service";
import type { CloudSyncService } from "../application/cloud-sync-service";
import type { components } from "../generated/api";
import { RouteSupport } from "./route-support";

type ConnectAccountBody = components["schemas"]["ConnectAccount"];
type ChangeAccountBody = components["schemas"]["ChangeAccount"];

export class AccountController {
	constructor(
		private readonly accounts: AccountService,
		private readonly sync: CloudSyncService,
	) {}

	router(): Router {
		const router = Router();
		router.get(
			"/",
			RouteSupport.wrap((_request, response) => this.list(response)),
		);
		router.post(
			"/",
			RouteSupport.wrap(async (request, response) => {
				const account = await this.accounts.connect(
					RouteSupport.ownerOf(response),
					request.body as ConnectAccountBody,
				);
				response.status(201).json(account.toJSON());
			}),
		);
		router.post(
			"/sync",
			RouteSupport.wrap(async (_request, response) => {
				await this.sync.syncOwner(RouteSupport.ownerOf(response));
				await this.list(response);
			}),
		);
		router.patch(
			"/:id",
			RouteSupport.wrap(async (request, response) => {
				const account = await this.accounts.change(
					RouteSupport.ownerOf(response),
					request.params.id!,
					request.body as ChangeAccountBody,
				);
				response.json(account.toJSON());
			}),
		);
		router.delete(
			"/:id",
			RouteSupport.wrap(async (request, response) => {
				await this.accounts.disconnect(RouteSupport.ownerOf(response), request.params.id!);
				response.status(204).end();
			}),
		);
		return router;
	}

	private async list(response: Response): Promise<void> {
		const ownerId = RouteSupport.ownerOf(response);
		const accounts = await this.accounts.list(ownerId);
		response.json({
			accounts: accounts.map((account) => account.toJSON()),
			expected: this.accounts.expected(ownerId, accounts),
		});
	}
}
