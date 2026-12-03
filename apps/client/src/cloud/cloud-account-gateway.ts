import type { SyncDirection, ProviderCredentials } from "@atd/core";
import type { ServerAuthorization } from "../accounts/server-sign-in";
import type { components } from "../generated/api";

export type CloudAccount = components["schemas"]["Account"];

export interface CloudAccountGateway {
	list(): Promise<CloudAccount[]>;
	connect(id: string, credentials: ProviderCredentials, direction: SyncDirection): Promise<void>;
	authorize(
		id: string,
		authorization: ServerAuthorization,
		direction: SyncDirection,
	): Promise<CloudAccount>;
	change(id: string, direction: Partial<SyncDirection>): Promise<void>;
	disconnect(id: string): Promise<void>;
	sync(): Promise<CloudAccount[]>;
}
