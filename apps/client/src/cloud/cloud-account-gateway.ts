import type { SyncDirection, ProviderCredentials } from "@atd/core";
import type { components } from "../generated/api";

export type CloudAccount = components["schemas"]["Account"];

export interface CloudAccountGateway {
	list(): Promise<CloudAccount[]>;
	connect(id: string, credentials: ProviderCredentials, direction: SyncDirection): Promise<void>;
	change(id: string, direction: Partial<SyncDirection>): Promise<void>;
	disconnect(id: string): Promise<void>;
	sync(): Promise<CloudAccount[]>;
}
