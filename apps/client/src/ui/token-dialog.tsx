import { useMemo, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { useI18n } from "../i18n/i18n-context";
import { AppText } from "./app-text";
import { CredentialField } from "./credential-field";
import { DialogKeys } from "./dialog-keys";
import { PressableSurface } from "./pressable-surface";
import { useTheme } from "./theme-context";
import { useBackHandler } from "./use-back-handler";

const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

export interface TokenDialogProps {
	readonly onSubmit: (token: string) => void;
	readonly onClose: () => void;
}

export function TokenDialog({ onSubmit, onClose }: TokenDialogProps) {
	const { t } = useI18n();
	const palette = useTheme();
	const [token, setToken] = useState("");
	const title = t("accounts.add", { name: t("provider.todoist") });
	const submit = () => {
		if (token.trim() !== "") {
			onSubmit(token);
		}
	};
	const latest = useRef({ submit, onClose });
	latest.current = { submit, onClose };
	const keys = useMemo(
		() => ({
			accept: () => latest.current.submit(),
			dismiss: () => latest.current.onClose(),
		}),
		[],
	);
	useBackHandler(() => {
		latest.current.onClose();
		return true;
	});
	const button = (label: string, onPress: () => void, primary: boolean) => (
		<PressableSurface
			accessibilityRole="button"
			accessibilityLabel={label}
			onPress={onPress}
			hoverColor={primary ? undefined : palette.surfaceHover}
			style={{
				paddingHorizontal: 16,
				paddingVertical: 8,
				borderRadius: 4,
				backgroundColor: primary ? palette.accent : "transparent",
			}}
		>
			<AppText weight="600" tone={primary ? "onAccent" : undefined}>
				{label}
			</AppText>
		</PressableSurface>
	);
	return (
		<View
			style={{
				...FILL,
				zIndex: 60,
				alignItems: "center",
				justifyContent: "center",
				backgroundColor: "rgba(0, 0, 0, 0.45)",
			}}
		>
			<Pressable accessibilityLabel={t("dialog.dismiss")} onPress={onClose} style={FILL} />
			<DialogKeys onAccept={keys.accept} onDismiss={keys.dismiss}>
				<View
					role="dialog"
					accessibilityLabel={title}
					style={{
						width: 360,
						maxWidth: "100%",
						padding: 24,
						borderRadius: 8,
						backgroundColor: palette.surface,
						borderWidth: 1,
						borderColor: palette.border,
						alignItems: "stretch",
					}}
				>
					<AppText role="heading" size={17} weight="600">
						{title}
					</AppText>
					<AppText tone="secondary" style={{ marginTop: 8 }}>
						{t("accounts.tokenHelp")}
					</AppText>
					<View style={{ alignItems: "center" }}>
						<CredentialField
							label={t("accounts.tokenLabel")}
							placeholder={t("accounts.tokenLabel")}
							value={token}
							onChange={setToken}
							onSubmit={submit}
							secure
							autoFocus
						/>
					</View>
					<View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 24, gap: 8 }}>
						{button(t("accounts.cancel"), onClose, false)}
						{button(t("accounts.tokenConnect"), submit, true)}
					</View>
				</View>
			</DialogKeys>
		</View>
	);
}
