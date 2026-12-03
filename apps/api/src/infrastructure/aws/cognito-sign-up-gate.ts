import type { ConfiguredUsers } from "../../application/configured-users";

export interface PreSignUpEvent {
	readonly triggerSource: string;
	readonly userName: string;
	readonly request: { readonly userAttributes: Readonly<Record<string, string | undefined>> };
}

export class CognitoSignUpGate {
	constructor(
		private readonly selfRegistration: boolean,
		private readonly users: ConfiguredUsers,
	) {}

	admit<T extends PreSignUpEvent>(event: T): T {
		if (this.selfRegistration || event.triggerSource === "PreSignUp_AdminCreateUser") {
			return event;
		}
		const provider = event.userName.split("_")[0]!.toLowerCase();
		const email = event.request.userAttributes.email ?? null;
		if (
			event.triggerSource === "PreSignUp_ExternalProvider" &&
			this.users.signingIn(provider, email) !== null
		) {
			return event;
		}
		throw new Error("This server does not accept new accounts");
	}
}
