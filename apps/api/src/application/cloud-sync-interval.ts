import { ValidationError } from "../domain/errors";

export const DEFAULT_SYNC_MINUTES = 5;

const LONGEST_MINUTES = 1440;

export class CloudSyncInterval {
	static parse(minutes: string | null): number {
		if (minutes === null) {
			return DEFAULT_SYNC_MINUTES;
		}
		const value = Number(minutes);
		if (!Number.isInteger(value) || value < 0 || value > LONGEST_MINUTES) {
			throw new ValidationError(
				`CLOUD_SYNC_INTERVAL_MINUTES must be a whole number from 0 to ${LONGEST_MINUTES}`,
			);
		}
		return value;
	}
}
