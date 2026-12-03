import type { SyncDirection, ProviderCredentials } from "@atd/core";
import type { ServerAuthorization } from "../accounts/server-sign-in";
import type { components } from "../generated/api";

export type CloudAccount = components["schemas"]["Account"];

export type ExpectedAccount = components["schemas"]["ExpectedAccount"];

export interface CloudListing {
	readonly accounts: CloudAccount[];
	readonly expected: ExpectedAccount[];
}

export interface CloudAccountGateway {
	list(): Promise<CloudListing>;
	connect(id: string, credentials: ProviderCredentials, direction: SyncDirection): Promise<void>;
	authorize(
		id: string,
		authorization: ServerAuthorization,
		direction: SyncDirection,
	): Promise<CloudAccount>;
	change(id: string, direction: Partial<SyncDirection>): Promise<void>;
	disconnect(id: string): Promise<void>;
	sync(): Promise<CloudListing>;
}
