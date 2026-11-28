import { ValidationError } from "./errors";

export const ACCOUNT_KINDS = ["microsoft", "todoist", "google"] as const;
export type AccountKind = (typeof ACCOUNT_KINDS)[number];

export type AccountStatus = "idle" | "failed" | "signInRequired";

export interface ConnectedAccountRecord {
	readonly ownerId: string;
	readonly id: string;
	readonly kind: AccountKind;
	readonly receive: boolean;
	readonly send: boolean;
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
		kind: AccountKind,
		secret: string,
		createdAt: Date,
	): ConnectedAccount {
		return new ConnectedAccount({
			ownerId,
			id,
			kind,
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

	get kind(): AccountKind {
		return this.record.kind;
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

	reauthorize(secret: string): ConnectedAccount {
		return new ConnectedAccount({ ...this.record, secret, status: "idle" });
	}

	synced(at: Date): ConnectedAccount {
		return new ConnectedAccount({
			...this.record,
			status: "idle",
			lastSyncedAt: at.toISOString(),
		});
	}

	failed(status: Exclude<AccountStatus, "idle">): ConnectedAccount {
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
