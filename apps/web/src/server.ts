import { resolve } from "node:path";
import { readPort } from "./port";
import { RuntimeConfig } from "./runtime-config";
import { WebHost } from "./web-host";

const directory = resolve(process.env.WEB_DIR?.trim() || "./web");
const host = new WebHost(directory, RuntimeConfig.from(process.env));

export const server = host.application().listen(readPort(process.env.PORT), "0.0.0.0");

process.once("SIGTERM", () => {
	server.close();
});
