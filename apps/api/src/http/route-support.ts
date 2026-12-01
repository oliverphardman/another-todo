import type { NextFunction, Request, RequestHandler, Response } from "express";
import type { Authenticator } from "./authenticator";

export type AsyncRoute = (request: Request, response: Response) => Promise<void>;

export class RouteSupport {
	static wrap(route: AsyncRoute): RequestHandler {
		return (request, response, next) => {
			route(request, response).catch(next);
		};
	}

	static authenticate(authenticator: Authenticator): RequestHandler {
		return (request: Request, response: Response, next: NextFunction) => {
			authenticator
				.authenticate(request)
				.then((ownerId) => {
					response.locals.ownerId = ownerId;
					next();
				})
				.catch(next);
		};
	}

	static refuseWhen(
		gate: { refuse(ownerId: string, feature: string): Promise<void> },
		feature: string,
	): RequestHandler {
		return (_request: Request, response: Response, next: NextFunction) => {
			gate
				.refuse(RouteSupport.ownerOf(response), feature)
				.then(() => next())
				.catch(next);
		};
	}

	static ownerOf(response: Response): string {
		return response.locals.ownerId as string;
	}
}
