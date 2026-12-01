import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import type { CredentialVault } from "../../application/credential-vault";
import { Settings } from "../../composition/env";
import type { Env } from "../../composition/platform";

const VERSION = "v1";
const IV_BYTES = 12;
const KEY_BYTES = 32;
const MINIMUM_SECRET_BYTES = 16;

export class AesCredentialVault implements CredentialVault {
	private readonly key: Buffer;

	constructor(secret: Buffer) {
		if (secret.length < MINIMUM_SECRET_BYTES) {
			throw new Error(`The secret key must be at least ${MINIMUM_SECRET_BYTES} characters`);
		}
		this.key = Buffer.from(
			hkdfSync("sha256", secret, "another-todo", "connected-account-credentials", KEY_BYTES),
		);
	}

	seal(plain: string, context: string): string {
		const iv = randomBytes(IV_BYTES);
		const cipher = createCipheriv("aes-256-gcm", this.key, iv);
		cipher.setAAD(Buffer.from(context));
		const sealed = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
		return [VERSION, iv, sealed, cipher.getAuthTag()]
			.map((part) => (typeof part === "string" ? part : part.toString("base64url")))
			.join(".");
	}

	open(sealed: string, context: string): string {
		const [version, iv, body, tag] = sealed.split(".");
		if (version !== VERSION || tag === undefined) {
			throw new Error("The stored credentials are not in a known format");
		}
		const decipher = createDecipheriv("aes-256-gcm", this.key, Buffer.from(iv!, "base64url"));
		decipher.setAAD(Buffer.from(context));
		decipher.setAuthTag(Buffer.from(tag, "base64url"));
		return Buffer.concat([
			decipher.update(Buffer.from(body!, "base64url")),
			decipher.final(),
		]).toString("utf8");
	}
}

export function environmentVault(env: Env): AesCredentialVault | null {
	const secret = new Settings(env).optional("SECRET_KEY");
	return secret === null ? null : new AesCredentialVault(Buffer.from(secret));
}

export const vaultProviders = { secrets: { environment: environmentVault } };
