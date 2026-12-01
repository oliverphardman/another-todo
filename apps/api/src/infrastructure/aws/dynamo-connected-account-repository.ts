import { ScanCommand, type DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { ConnectedAccount } from "../../domain/connected-account";
import type { ConnectedAccountRepository } from "../../domain/connected-account-repository";
import { DynamoRepository } from "./dynamo-repository";

type AccountRecord = ReturnType<ConnectedAccount["toRecord"]>;

export class DynamoConnectedAccountRepository
	extends DynamoRepository<ConnectedAccount, AccountRecord>
	implements ConnectedAccountRepository
{
	constructor(
		private readonly documents: DynamoDBDocumentClient,
		private readonly table: string,
	) {
		super(documents, table);
	}

	async owners(): Promise<string[]> {
		const owners = new Set<string>();
		let startKey: Record<string, unknown> | undefined;
		do {
			const page = await this.documents.send(
				new ScanCommand({
					TableName: this.table,
					ProjectionExpression: "ownerId",
					ExclusiveStartKey: startKey,
				}),
			);
			for (const item of page.Items ?? []) {
				owners.add(item.ownerId as string);
			}
			startKey = page.LastEvaluatedKey;
		} while (startKey !== undefined);
		return [...owners].sort();
	}

	protected toRecord(account: ConnectedAccount): AccountRecord {
		return account.toRecord();
	}

	protected restore(record: AccountRecord): ConnectedAccount {
		return ConnectedAccount.restore(record);
	}
}
