import type { ProviderKind } from "@atd/core";

export interface Account {
	readonly id: string;
	readonly kind: ProviderKind;
	readonly providerId?: string;
	readonly receive: boolean;
	readonly send: boolean;
	readonly intervalMinutes?: number;
}
