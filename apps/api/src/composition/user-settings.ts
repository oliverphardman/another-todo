import { ConfiguredUsers } from "../application/configured-users";
import type { Settings } from "./env";

export function readSelfRegistration(settings: Settings): boolean {
	const value = settings.optional("SELF_SERVICE_REGISTRATION")?.toLowerCase() ?? "false";
	if (value !== "true" && value !== "false") {
		throw new Error("SELF_SERVICE_REGISTRATION must be true or false");
	}
	return value === "true";
}

export function readUsers(settings: Settings): ConfiguredUsers {
	return ConfiguredUsers.parse(settings.optional("USERS"));
}
