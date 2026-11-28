import { Router, type Response } from "express";
import type { EncryptionService } from "../application/encryption-service";
import type { EncryptionProfile } from "../domain/encryption-profile";
import type { components } from "../generated/api";
import { RouteSupport } from "./route-support";

type EnableBody = components["schemas"]["EnableEncryption"];

export class EncryptionController {
	constructor(private readonly service: EncryptionService) {}

	router(): Router {
		const router = Router();
		router.get(
			"/",
			RouteSupport.wrap(async (_request, response) => {
				const profile = await this.service.profile(RouteSupport.ownerOf(response));
				EncryptionController.answer(response, profile);
			}),
		);
		router.put(
			"/",
			RouteSupport.wrap(async (request, response) => {
				const { keyId, check } = request.body as EnableBody;
				const owner = RouteSupport.ownerOf(response);
				EncryptionController.answer(response, await this.service.enable(owner, keyId, check));
			}),
		);
		router.delete(
			"/",
			RouteSupport.wrap(async (_request, response) => {
				await this.service.disable(RouteSupport.ownerOf(response));
				response.status(204).end();
			}),
		);
		return router;
	}

	private static answer(response: Response, profile: EncryptionProfile | null): void {
		response.json({
			enabled: profile !== null,
			keyId: profile?.keyId ?? null,
			check: profile?.check ?? null,
		});
	}
}
