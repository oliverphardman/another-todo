import type { SyncDirection, ProviderCredentials } from "@atd/core";
import type { ServerAuthorization } from "../accounts/server-sign-in";
import type { AuthorizedHttp } from "../api/authorized-http";
import type { components } from "../generated/api";
import type { CloudAccount, CloudAccountGateway, CloudListing } from "./cloud-account-gateway";

type Accounts = components["schemas"]["AccountCollection"];

export class HttpCloudAccountGateway implements CloudAccountGateway {
	constructor(private readonly http: AuthorizedHttp) {}

	list(): Promise<CloudListing> {
		return this.listing("GET", "/accounts");
	}

	async connect(
		id: string,
		credentials: ProviderCredentials,
		{ receive, send }: SyncDirection,
	): Promise<void> {
		await this.http.request("POST", "/accounts", { id, credentials, receive, send });
	}

	authorize(
		id: string,
		authorization: ServerAuthorization,
		{ receive, send }: SyncDirection,
	): Promise<CloudAccount> {
		return this.http.request<CloudAccount>("POST", "/accounts", {
			id,
			authorization,
			receive,
			send,
		});
	}

	async change(id: string, direction: Partial<SyncDirection>): Promise<void> {
		await this.http.request("PATCH", HttpCloudAccountGateway.path(id), direction);
	}

	async disconnect(id: string): Promise<void> {
		await this.http.request("DELETE", HttpCloudAccountGateway.path(id));
	}

	sync(): Promise<CloudListing> {
		return this.listing("POST", "/accounts/sync");
	}

	private async listing(method: "GET" | "POST", path: string): Promise<CloudListing> {
		const { accounts, expected } = await this.http.request<Partial<Accounts>>(method, path);
		return { accounts: accounts!, expected: expected ?? [] };
	}

	private static path(id: string): string {
		return `/accounts/${encodeURIComponent(id)}`;
	}
}
