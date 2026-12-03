import type { IdGenerator } from "@atd/core";
import { randomUUID } from "node:crypto";

export class UuidGenerator implements IdGenerator {
	next(): string {
		return randomUUID();
	}
}
