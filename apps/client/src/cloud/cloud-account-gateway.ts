import type { ProviderCredentials } from "@atd/core";
import type { AccountDirection } from "../accounts/account-registry";
import type { components } from "../generated/api";

export type CloudAccount = components["schemas"]["Account"];

export interface CloudAccountGateway {
	list(): Promise<CloudAccount[]>;
	connect(id: string, credentials: ProviderCredentials, direction: AccountDirection): Promise<void>;
	change(id: string, direction: Partial<AccountDirection>): Promise<void>;
	disconnect(id: string): Promise<void>;
	sync(): Promise<CloudAccount[]>;
}
