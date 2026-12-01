import {
	DeleteCommand,
	GetCommand,
	PutCommand,
	QueryCommand,
	ScanCommand,
	type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";

type Item = Record<string, unknown>;

export class FakeDocumentClient {
	readonly items = new Map<string, Item>();

	constructor(private readonly pageSize = 1000) {}

	private static key(table: unknown, ownerId: unknown, id: unknown): string {
		return `${String(table)}|${String(ownerId)}#${String(id)}`;
	}

	async send(command: unknown): Promise<Record<string, unknown>> {
		if (command instanceof PutCommand) {
			const item = command.input.Item as Item;
			const stored = FakeDocumentClient.key(command.input.TableName, item.ownerId, item.id);
			this.check(command, this.items.get(stored));
			this.items.set(stored, item);
			return {};
		}
		if (command instanceof GetCommand) {
			const key = command.input.Key as Item;
			return {
				Item: this.items.get(FakeDocumentClient.key(command.input.TableName, key.ownerId, key.id)),
			};
		}
		if (command instanceof DeleteCommand) {
			const key = command.input.Key as Item;
			this.items.delete(FakeDocumentClient.key(command.input.TableName, key.ownerId, key.id));
			return {};
		}
		if (command instanceof QueryCommand) {
			return this.query(command);
		}
		if (command instanceof ScanCommand) {
			return this.page(
				[...this.items.entries()]
					.filter(([key]) => key.startsWith(`${command.input.TableName}|`))
					.map(([, item]) => item),
				command.input.ExclusiveStartKey,
			);
		}
		throw new Error("Unsupported command");
	}

	private query(command: QueryCommand): Record<string, unknown> {
		const ownerId = command.input.ExpressionAttributeValues?.[":ownerId"];
		const all = [...this.items.entries()]
			.filter(
				([key, item]) => key.startsWith(`${command.input.TableName}|`) && item.ownerId === ownerId,
			)
			.map(([, item]) => item);
		return this.page(all, command.input.ExclusiveStartKey);
	}

	private page(all: Item[], startKey: Item | undefined): Record<string, unknown> {
		const start = Number(startKey?.offset ?? 0);
		const page = all.slice(start, start + this.pageSize);
		const next = start + this.pageSize;
		return next < all.length
			? { Items: page, LastEvaluatedKey: { offset: next } }
			: { Items: page };
	}

	private check(command: PutCommand, existing: Item | undefined): void {
		const now = command.input.ExpressionAttributeValues?.[":now"];
		if (
			command.input.ConditionExpression !== undefined &&
			existing !== undefined &&
			Number(existing.expiresAt) > Number(now)
		) {
			throw Object.assign(new Error("The conditional request failed"), {
				name: "ConditionalCheckFailedException",
			});
		}
	}

	asClient(): DynamoDBDocumentClient {
		return this as unknown as DynamoDBDocumentClient;
	}
}

export class EmptyQueryClient {
	async send(): Promise<Record<string, unknown>> {
		return {};
	}

	asClient(): DynamoDBDocumentClient {
		return this as unknown as DynamoDBDocumentClient;
	}
}

export class FailingClient {
	async send(): Promise<never> {
		throw new Error("database offline");
	}

	asClient(): DynamoDBDocumentClient {
		return this as unknown as DynamoDBDocumentClient;
	}
}
