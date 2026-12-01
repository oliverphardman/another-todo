import type { AuthorizedHttp } from "../api/authorized-http";
import type { EncryptionGateway, EncryptionStatus } from "./encryption-gateway";

export class HttpEncryptionGateway implements EncryptionGateway {
	constructor(private readonly http: AuthorizedHttp) {}

	status(): Promise<EncryptionStatus> {
		return this.http.request<EncryptionStatus>("GET", "/encryption");
	}

	async enable(keyId: string, check: string): Promise<void> {
		await this.http.request("PUT", "/encryption", { keyId, check });
	}

	async disable(): Promise<void> {
		await this.http.request("DELETE", "/encryption");
	}
}
