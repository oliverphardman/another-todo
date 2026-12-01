import { Router } from "express";
import { NotFoundError } from "../domain/errors";

export class UnavailableController {
	constructor(private readonly reason: string) {}

	router(): Router {
		const router = Router();
		router.use(() => {
			throw new NotFoundError(this.reason);
		});
		return router;
	}
}
