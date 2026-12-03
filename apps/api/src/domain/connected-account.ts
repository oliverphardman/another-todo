import type { MirrorFailure, ProviderKind } from "@atd/core";
import { ValidationError } from "./errors";

export type AccountStatus = "idle" | MirrorFailure;

export interface ConnectedAccountRecord {
	readonly ownerId: string;
	readonly id: string;
	readonly kind: ProviderKind;
	readonly receive: boolean;
	readonly send: boolean;
	readonly providerId?: string;
	readonly upn?: string;
	readonly status: AccountStatus;
	readonly lastSyncedAt: string | null;
	readonly createdAt: string;
	readonly secret: string;
}

export interface AccountDirection {
	readonly receive?: unknown;
	readonly send?: unknown;
}

export class ConnectedAccount {
	private constructor(private readonly record: ConnectedAccountRecord) {}

	static create(
		ownerId: string,
		id: string,
		kind: ProviderKind,
		secret: string,
		createdAt: Date,
		providerId?: string,
		upn?: string,
	): ConnectedAccount {
		return new ConnectedAccount({
			ownerId,
			id,
			kind,
			...(providerId !== undefined && { providerId }),
			...(upn !== undefined && { upn }),
			receive: true,
			send: true,
			status: "idle",
			lastSyncedAt: null,
			createdAt: createdAt.toISOString(),
			secret,
		});
	}

	static restore(record: ConnectedAccountRecord): ConnectedAccount {
		return new ConnectedAccount(record);
	}

	get ownerId(): string {
		return this.record.ownerId;
	}

	get id(): string {
		return this.record.id;
	}

	get kind(): ProviderKind {
		return this.record.kind;
	}

	get providerId(): string | null {
		return this.record.providerId ?? null;
	}

	get upn(): string | null {
		return this.record.upn ?? null;
	}

	get receive(): boolean {
		return this.record.receive;
	}

	get send(): boolean {
		return this.record.send;
	}

	get active(): boolean {
		return this.receive || this.send;
	}

	get createdAt(): string {
		return this.record.createdAt;
	}

	get secret(): string {
		return this.record.secret;
	}

	direct({ receive, send }: AccountDirection): ConnectedAccount {
		return new ConnectedAccount({
			...this.record,
			receive: ConnectedAccount.flag("receive", receive, this.receive),
			send: ConnectedAccount.flag("send", send, this.send),
		});
	}

	keep(secret: string): ConnectedAccount {
		return new ConnectedAccount({ ...this.record, secret });
	}

	reauthorize(secret: string, providerId: string, upn?: string): ConnectedAccount {
		return new ConnectedAccount({
			...this.record,
			secret,
			providerId,
			...(upn !== undefined && { upn }),
			status: "idle",
		});
	}

	synced(at: Date, providerId: string): ConnectedAccount {
		return new ConnectedAccount({
			...this.record,
			providerId,
			status: "idle",
			lastSyncedAt: at.toISOString(),
		});
	}

	failed(status: MirrorFailure): ConnectedAccount {
		return new ConnectedAccount({ ...this.record, status });
	}

	toRecord(): ConnectedAccountRecord {
		return this.record;
	}

	toJSON(): Omit<ConnectedAccountRecord, "ownerId" | "secret"> {
		const { ownerId: _ownerId, secret: _secret, ...view } = this.record;
		return view;
	}

	private static flag(name: string, value: unknown, otherwise: boolean): boolean {
		if (value === undefined) {
			return otherwise;
		}
		if (typeof value !== "boolean") {
			throw new ValidationError(`${name} must be true or false`);
		}
		return value;
	}
}
