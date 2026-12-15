export class ProviderUnavailableError extends Error {
	constructor(message = "The provider is unavailable", options?: ErrorOptions) {
		super(message, options);
		this.name = "ProviderUnavailableError";
	}
}

export class ProviderRejectedError extends Error {
	constructor(message = "The provider refused the change", options?: ErrorOptions) {
		super(message, options);
		this.name = "ProviderRejectedError";
	}
}

export class AuthRequiredError extends Error {
	constructor(message = "Sign in required", options?: ErrorOptions) {
		super(message, options);
		this.name = "AuthRequiredError";
	}
}

export class DomainError extends Error {
	constructor(message: string) {
		super(message);
		this.name = new.target.name;
	}
}

export class ValidationError extends DomainError {}

export class NotFoundError extends DomainError {}

export class ForbiddenError extends DomainError {}
