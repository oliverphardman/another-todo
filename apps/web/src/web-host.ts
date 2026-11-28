import { join } from "node:path";
import express, { type Express } from "express";
import type { RuntimeConfig } from "./runtime-config";

const IMMUTABLE = "public,max-age=31536000,immutable";
const HASHED = /[/\\]_expo[/\\]static[/\\]|[/\\]assets[/\\]/;

export class WebHost {
	constructor(
		private readonly directory: string,
		private readonly runtime: RuntimeConfig,
	) {}

	application(): Express {
		const app = express();
		app.disable("x-powered-by");
		app.use((_request, response, next) => {
			response.set("X-Content-Type-Options", "nosniff");
			response.set("Referrer-Policy", "no-referrer");
			next();
		});
		app.get("/runtime-config.js", (_request, response) => {
			response
				.type("application/javascript")
				.set("Cache-Control", "no-store")
				.send(this.runtime.script());
		});
		app.use(
			express.static(this.directory, {
				index: false,
				setHeaders: (response, path) => {
					response.setHeader("Cache-Control", HASHED.test(path) ? IMMUTABLE : "no-cache");
				},
			}),
		);
		app.get("*", (_request, response, next) => {
			response.sendFile(
				join(this.directory, "index.html"),
				{ headers: { "Cache-Control": "no-cache" }, cacheControl: false },
				(error) => {
					if (error) {
						next();
					}
				},
			);
		});
		return app;
	}
}
