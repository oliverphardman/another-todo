import { DomainError } from "@atd/core";

export { DomainError, ForbiddenError, NotFoundError, ValidationError } from "@atd/core";

export class UnauthorizedError extends DomainError {}

export class UnavailableError extends DomainError {}
