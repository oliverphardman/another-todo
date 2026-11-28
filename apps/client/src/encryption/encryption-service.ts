import { Base64Url } from "@atd/core";
import { ApiError } from "../api/errors";
import type { RandomSource } from "../domain/random";
import type { LocalizedText } from "../i18n/i18n";
import { Observable } from "../state/observable";
import type { KeyValueStore } from "../storage/key-value-store";
import type { EncryptionGateway, EncryptionStatus } from "./encryption-gateway";
import { EncryptionLockedError } from "./encryption-errors";
import { RecoveryKey } from "./recovery-key";
import { TextCipher } from "./text-cipher";

export type EncryptionPhase = "unavailable" | "unknown" | "off" | "locked" | "on";

export interface EncryptionState {
	readonly phase: EncryptionPhase;
	readonly busy: boolean;
	readonly error: LocalizedText | null;
}

export interface EncryptedData {
	synchronize(): Promise<boolean>;
	rewrite(): void;
}

export const ENCRYPTION_KEY = "atd.e2ee";

export class EncryptionService extends Observable<EncryptionState> {
	private key: Uint8Array | null = null;
	private data!: EncryptedData;

	constructor(
		private readonly gateway: EncryptionGateway,
		private readonly tokens: KeyValueStore,
		private readonly random: RandomSource | null,
		available: boolean,
	) {
		super({ phase: available ? "unknown" : "unavailable", busy: false, error: null });
	}

	get canEncrypt(): boolean {
		return this.random !== null;
	}

	attach(data: EncryptedData): void {
		this.data = data;
	}

	async prepare(): Promise<void> {
		if (this.get().phase === "unavailable") {
			return;
		}
		await this.apply(await this.gateway.status());
		if (this.get().phase === "locked") {
			throw new EncryptionLockedError();
		}
	}

	async refresh(): Promise<void> {
		await this.prepare().catch(() => undefined);
	}

	seal(text: string): string {
		const { phase } = this.get();
		if (phase === "locked") {
			throw new EncryptionLockedError();
		}
		return phase === "on" ? this.cipher()!.seal(text) : text;
	}

	open(value: string): string {
		return this.cipher()?.open(value) ?? value;
	}

	recoveryKey(): string | null {
		return this.get().phase === "on" ? RecoveryKey.format(this.key!) : null;
	}

	enable(): Promise<boolean> {
		return this.attempt(async () => {
			await this.settle();
			const key = RecoveryKey.generate(this.random!);
			const cipher = new TextCipher(key, this.random!);
			await this.keep(key);
			await this.gateway.enable(cipher.keyId, cipher.check());
			this.mark("on");
			this.data.rewrite();
			await this.data.synchronize();
		});
	}

	unlock(entered: string): Promise<boolean> {
		return this.attempt(async () => {
			const key = RecoveryKey.parse(entered);
			const status = await this.gateway.status();
			if (key === null || !this.matches(key, status)) {
				throw new WrongKeyError();
			}
			await this.keep(key);
			this.mark("on");
			await this.data.synchronize();
		});
	}

	disable(): Promise<boolean> {
		return this.attempt(async () => {
			await this.settle();
			await this.gateway.disable();
			this.mark("off");
			this.data.rewrite();
			await this.data.synchronize();
		});
	}

	private async settle(): Promise<void> {
		if (!(await this.data.synchronize())) {
			throw new PendingChangesError();
		}
	}

	private async apply({ enabled, keyId, check }: EncryptionStatus): Promise<void> {
		if (this.key === null) {
			const stored = await this.tokens.get(ENCRYPTION_KEY);
			this.key = stored === null ? null : Base64Url.decode(stored);
		}
		if (!enabled) {
			this.mark("off");
			return;
		}
		const known = this.key !== null && this.matches(this.key, { enabled, keyId, check });
		this.mark(known ? "on" : "locked");
	}

	private matches(key: Uint8Array, { keyId, check }: EncryptionStatus): boolean {
		const cipher = new TextCipher(key, this.random ?? NO_RANDOM);
		return cipher.keyId === keyId && check !== null && cipher.opens(check);
	}

	private cipher(): TextCipher | null {
		return this.key === null ? null : new TextCipher(this.key, this.random ?? NO_RANDOM);
	}

	private async keep(key: Uint8Array): Promise<void> {
		await this.tokens.set(ENCRYPTION_KEY, Base64Url.encode(key));
		this.key = key;
	}

	private mark(phase: EncryptionPhase): void {
		if (this.get().phase !== phase) {
			this.set({ ...this.get(), phase });
		}
	}

	private async attempt(change: () => Promise<void>): Promise<boolean> {
		this.set({ ...this.get(), busy: true, error: null });
		try {
			await change();
			this.set({ ...this.get(), busy: false });
			return true;
		} catch (error) {
			this.set({ ...this.get(), busy: false, error: EncryptionService.describe(error) });
			return false;
		}
	}

	private static describe(error: unknown): LocalizedText {
		if (error instanceof WrongKeyError) {
			return { key: "encryption.wrongKey" };
		}
		if (error instanceof PendingChangesError) {
			return { key: "encryption.pending" };
		}
		return error instanceof ApiError
			? { message: error.message }
			: { key: "encryption.unreachable" };
	}
}

class WrongKeyError extends Error {}

class PendingChangesError extends Error {}

const NO_RANDOM: RandomSource = {
	bytes: () => {
		throw new Error("This device cannot create secure random values");
	},
};
