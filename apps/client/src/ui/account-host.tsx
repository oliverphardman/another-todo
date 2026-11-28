import type { ProviderKind } from "@atd/core";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { View } from "react-native";
import type { AccountSync } from "../accounts/account-sync";
import { Observable } from "../state/observable";
import { useContainer } from "./container-context";
import { useObservable } from "./hooks";
import { TokenDialog } from "./token-dialog";

export interface AccountPrompt {
	readonly askingToken: boolean;
	readonly failed: ProviderKind | null;
}

const IDLE: AccountPrompt = { askingToken: false, failed: null };

export class AccountController extends Observable<AccountPrompt> {
	constructor(private readonly accounts: Pick<AccountSync, "connect">) {
		super(IDLE);
	}

	begin(kind: ProviderKind): void {
		if (kind === "todoist") {
			this.set({ askingToken: true, failed: null });
			return;
		}
		void this.finish(kind);
	}

	async finish(kind: ProviderKind, secret?: string): Promise<void> {
		this.set(IDLE);
		if (!(await this.accounts.connect(kind, secret))) {
			this.set({ ...this.get(), failed: kind });
		}
	}

	cancel(): void {
		this.set(IDLE);
	}
}

const NOWHERE = { connect: () => Promise.resolve(false) };

const AccountContext = createContext(new AccountController(NOWHERE));

export function useAccountController(): AccountController {
	return useContext(AccountContext);
}

export function AccountHost({ children }: { children: ReactNode }) {
	const { accounts } = useContainer();
	const controller = useMemo(() => new AccountController(accounts), [accounts]);
	const { askingToken } = useObservable(controller);
	return (
		<AccountContext.Provider value={controller}>
			<View style={{ flex: 1 }}>
				{children}
				{askingToken ? (
					<TokenDialog
						onSubmit={(token) => void controller.finish("todoist", token)}
						onClose={() => controller.cancel()}
					/>
				) : null}
			</View>
		</AccountContext.Provider>
	);
}
