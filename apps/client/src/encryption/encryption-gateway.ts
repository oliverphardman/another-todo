import type { components } from "../generated/api";

export type EncryptionStatus = components["schemas"]["Encryption"];

export interface EncryptionGateway {
	status(): Promise<EncryptionStatus>;
	enable(keyId: string, check: string): Promise<void>;
	disable(): Promise<void>;
}
