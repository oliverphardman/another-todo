import {
	PROVIDER_KINDS,
	PROVIDER_SERVICES,
	SERVICES_BY_PROVIDER,
	type ProviderKind,
	type ProviderService,
} from "@atd/core";
import { ValidationError } from "../domain/errors";

export interface ConnectedIdentity {
	readonly provider: ProviderKind;
	readonly upn: string;
	readonly services: readonly ProviderService[];
}

export interface ConfiguredUser {
	readonly username: string;
	readonly initialPassword: string | null;
	readonly email: string | null;
	readonly connectedAccounts: readonly ConnectedIdentity[];
}

export interface ExpectedAccount {
	readonly kind: ProviderKind;
	readonly upn: string;
}

export interface AccountRoster {
	expectedFor(username: string): readonly ExpectedAccount[];
}

export const USERNAME = /^[A-Za-z0-9._@+-]{1,64}$/;
export const MINIMUM_PASSWORD = 8;

type Fields = Readonly<Record<string, unknown>>;

export class ConfiguredUsers implements AccountRoster {
	constructor(readonly all: readonly ConfiguredUser[] = []) {}

	static parse(json: string | null): ConfiguredUsers {
		if (json === null) {
			return new ConfiguredUsers();
		}
		const users = UsersReader.list("USERS", UsersReader.json(json)).map((entry, index) =>
			UsersReader.user(`USERS[${index}]`, entry),
		);
		UsersReader.unique(
			"username",
			users.map((user) => user.username.toLowerCase()),
		);
		UsersReader.unique(
			"sign-in",
			users.flatMap((user) =>
				user.connectedAccounts
					.filter((account) => account.services.includes("authentication"))
					.map((account) => `${account.provider} ${account.upn.toLowerCase()}`),
			),
		);
		return new ConfiguredUsers(users);
	}

	get signInProviders(): ProviderKind[] {
		return PROVIDER_KINDS.filter((kind) =>
			this.all.some((user) =>
				user.connectedAccounts.some(
					(account) => account.provider === kind && account.services.includes("authentication"),
				),
			),
		);
	}

	signingIn(provider: string, upn: string | null): ConfiguredUser | null {
		return (
			this.all.find((user) =>
				user.connectedAccounts.some(
					(account) =>
						account.provider === provider &&
						account.services.includes("authentication") &&
						account.upn.toLowerCase() === upn?.toLowerCase(),
				),
			) ?? null
		);
	}

	expectedFor(username: string): ExpectedAccount[] {
		return (this.all.find((user) => user.username === username)?.connectedAccounts ?? [])
			.filter((account) => account.services.includes("tasks"))
			.map(({ provider, upn }) => ({ kind: provider, upn }));
	}
}

class UsersReader {
	static json(text: string): unknown {
		try {
			return JSON.parse(text);
		} catch {
			throw new ValidationError("USERS must be valid JSON");
		}
	}

	static list(name: string, value: unknown): unknown[] {
		if (!Array.isArray(value)) {
			throw new ValidationError(`${name} must be a list`);
		}
		return value;
	}

	static user(name: string, value: unknown): ConfiguredUser {
		const fields = UsersReader.fields(name, value, [
			"username",
			"initialPassword",
			"email",
			"connectedAccounts",
		]);
		const { username, initialPassword, email } = fields;
		if (typeof username !== "string" || !USERNAME.test(username)) {
			throw new ValidationError(`${name}.username must be 1 to 64 letters, digits or . _ @ + -`);
		}
		if (
			initialPassword !== undefined &&
			(typeof initialPassword !== "string" || initialPassword.length < MINIMUM_PASSWORD)
		) {
			throw new ValidationError(
				`${name}.initialPassword must be at least ${MINIMUM_PASSWORD} characters`,
			);
		}
		const connectedAccounts = UsersReader.list(
			`${name}.connectedAccounts`,
			fields.connectedAccounts ?? [],
		).map((entry, index) => UsersReader.account(`${name}.connectedAccounts[${index}]`, entry));
		if (
			initialPassword === undefined &&
			!connectedAccounts.some((account) => account.services.includes("authentication"))
		) {
			throw new ValidationError(
				`${name} needs an initialPassword or a connected account that signs in`,
			);
		}
		return {
			username,
			initialPassword: initialPassword ?? null,
			email: email === undefined ? null : UsersReader.text(`${name}.email`, email),
			connectedAccounts,
		};
	}

	static unique(what: string, values: readonly string[]): void {
		const repeated = values.find((value, index) => values.indexOf(value) !== index);
		if (repeated !== undefined) {
			throw new ValidationError(`USERS repeats the ${what} ${repeated}`);
		}
	}

	private static account(name: string, value: unknown): ConnectedIdentity {
		const fields = UsersReader.fields(name, value, ["provider", "upn", "services"]);
		const provider = PROVIDER_KINDS.find((kind) => kind === fields.provider);
		if (provider === undefined) {
			throw new ValidationError(`${name}.provider must be ${PROVIDER_KINDS.join(" or ")}`);
		}
		const offered = SERVICES_BY_PROVIDER[provider];
		const services = UsersReader.list(`${name}.services`, fields.services ?? offered);
		const chosen = PROVIDER_SERVICES.filter((service) => services.includes(service));
		if (
			services.length === 0 ||
			chosen.length !== services.length ||
			chosen.some((service) => !offered.includes(service))
		) {
			throw new ValidationError(`${name}.services can only list ${offered.join(" and ")}`);
		}
		return { provider, upn: UsersReader.text(`${name}.upn`, fields.upn), services: chosen };
	}

	private static fields(name: string, value: unknown, known: readonly string[]): Fields {
		if (typeof value !== "object" || value === null || Array.isArray(value)) {
			throw new ValidationError(`${name} must be an object`);
		}
		const unknown = Object.keys(value).find((key) => !known.includes(key));
		if (unknown !== undefined) {
			throw new ValidationError(`${name}.${unknown} is not a setting`);
		}
		return value as Fields;
	}

	private static text(name: string, value: unknown): string {
		if (typeof value !== "string" || value.trim() === "") {
			throw new ValidationError(`${name} must be text`);
		}
		return value.trim();
	}
}
