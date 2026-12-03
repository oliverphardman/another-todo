import type { ProviderKind } from "./provider-credentials";

export const PROVIDER_SERVICES = ["authentication", "tasks"] as const;

export type ProviderService = (typeof PROVIDER_SERVICES)[number];

export const SERVICES_BY_PROVIDER: Readonly<Record<ProviderKind, readonly ProviderService[]>> = {
	microsoft: ["authentication", "tasks"],
	google: ["authentication", "tasks"],
	todoist: ["tasks"],
};
