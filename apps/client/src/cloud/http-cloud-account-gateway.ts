import type { SyncDirection, ProviderCredentials } from "@atd/core";
import type { AuthorizedHttp } from "../api/authorized-http";
import type { components } from "../generated/api";
import type { CloudAccount, CloudAccountGateway } from "./cloud-account-gateway";

type Accounts = components["schemas"]["AccountCollection"];

export class HttpCloudAccountGateway implements CloudAccountGateway {
	constructor(private readonly http: AuthorizedHttp) {}

	async list(): Promise<CloudAccount[]> {
		return (await this.http.request<Accounts>("GET", "/accounts")).accounts;
	}

	async connect(
		id: string,
		credentials: ProviderCredentials,
		{ receive, send }: SyncDirection,
	): Promise<void> {
		await this.http.request("POST", "/accounts", { id, credentials, receive, send });
	}

	async change(id: string, direction: Partial<SyncDirection>): Promise<void> {
		await this.http.request("PATCH", HttpCloudAccountGateway.path(id), direction);
	}

	async disconnect(id: string): Promise<void> {
		await this.http.request("DELETE", HttpCloudAccountGateway.path(id));
	}

	async sync(): Promise<CloudAccount[]> {
		return (await this.http.request<Accounts>("POST", "/accounts/sync")).accounts;
	}

	private static path(id: string): string {
		return `/accounts/${encodeURIComponent(id)}`;
	}
}
