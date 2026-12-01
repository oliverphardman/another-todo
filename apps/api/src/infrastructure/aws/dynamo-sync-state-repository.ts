import { randomUUID } from "node:crypto";
import {
	DeleteCommand,
	GetCommand,
	PutCommand,
	type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import type { AccountLinks, SyncStateRepository } from "../../domain/sync-state-repository";

export const LINK_CHUNK_LENGTH = 100_000;

interface Pointer {
	readonly generation: string;
	readonly chunks: number;
}

export class DynamoSyncStateRepository implements SyncStateRepository {
	constructor(
		private readonly client: DynamoDBDocumentClient,
		private readonly tableName: string,
		private readonly chunkLength: number = LINK_CHUNK_LENGTH,
	) {}

	async load(ownerId: string, accountId: string): Promise<AccountLinks | null> {
		const pointer = await this.pointer(ownerId, accountId);
		if (pointer === null) {
			return null;
		}
		const parts: string[] = [];
		for (let index = 0; index < pointer.chunks; index += 1) {
			const chunk = await this.get(
				ownerId,
				DynamoSyncStateRepository.chunk(accountId, pointer, index),
			);
			parts.push(chunk!.part as string);
		}
		return JSON.parse(parts.join("")) as AccountLinks;
	}

	async save(ownerId: string, accountId: string, links: AccountLinks): Promise<void> {
		const previous = await this.pointer(ownerId, accountId);
		const text = JSON.stringify(links);
		const pointer = {
			generation: randomUUID(),
			chunks: Math.ceil(text.length / this.chunkLength),
		};
		for (let index = 0; index < pointer.chunks; index += 1) {
			await this.put({
				ownerId,
				id: DynamoSyncStateRepository.chunk(accountId, pointer, index),
				part: text.slice(index * this.chunkLength, (index + 1) * this.chunkLength),
			});
		}
		await this.put({ ownerId, id: DynamoSyncStateRepository.head(accountId), ...pointer });
		await this.discard(ownerId, accountId, previous);
	}

	async forget(ownerId: string, accountId: string): Promise<void> {
		const previous = await this.pointer(ownerId, accountId);
		await this.remove(ownerId, DynamoSyncStateRepository.head(accountId));
		await this.discard(ownerId, accountId, previous);
	}

	async lease(ownerId: string, now: Date, until: Date): Promise<boolean> {
		try {
			await this.client.send(
				new PutCommand({
					TableName: this.tableName,
					Item: { ownerId, id: "lease", expiresAt: until.getTime() },
					ConditionExpression: "attribute_not_exists(ownerId) OR expiresAt <= :now",
					ExpressionAttributeValues: { ":now": now.getTime() },
				}),
			);
			return true;
		} catch (error) {
			if ((error as Error).name === "ConditionalCheckFailedException") {
				return false;
			}
			throw error;
		}
	}

	release(ownerId: string): Promise<void> {
		return this.remove(ownerId, "lease");
	}

	private async pointer(ownerId: string, accountId: string): Promise<Pointer | null> {
		const item = await this.get(ownerId, DynamoSyncStateRepository.head(accountId));
		return item === undefined ? null : (item as unknown as Pointer);
	}

	private async discard(ownerId: string, accountId: string, pointer: Pointer | null) {
		for (let index = 0; index < (pointer?.chunks ?? 0); index += 1) {
			await this.remove(ownerId, DynamoSyncStateRepository.chunk(accountId, pointer!, index));
		}
	}

	private async get(ownerId: string, id: string): Promise<Record<string, unknown> | undefined> {
		const result = await this.client.send(
			new GetCommand({ TableName: this.tableName, Key: { ownerId, id }, ConsistentRead: true }),
		);
		return result.Item;
	}

	private async put(item: Record<string, unknown>): Promise<void> {
		await this.client.send(new PutCommand({ TableName: this.tableName, Item: item }));
	}

	private async remove(ownerId: string, id: string): Promise<void> {
		await this.client.send(new DeleteCommand({ TableName: this.tableName, Key: { ownerId, id } }));
	}

	private static head(accountId: string): string {
		return `links#${accountId}`;
	}

	private static chunk(accountId: string, { generation }: Pointer, index: number): string {
		return `links#${accountId}#${generation}#${index}`;
	}
}
