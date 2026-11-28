import { useMemo, useRef, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useI18n } from "../i18n/i18n-context";
import { AppText } from "./app-text";
import { CredentialField } from "./credential-field";
import { DialogKeys } from "./dialog-keys";
import { PressableSurface } from "./pressable-surface";
import { useTheme } from "./theme-context";
import { fontStyle } from "./typeface";
import { useBackHandler } from "./use-back-handler";

const FILL = { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 } as const;

export interface PromptDialogProps {
	readonly title: string;
	readonly help: string;
	readonly label: string;
	readonly confirmLabel: string;
	readonly cancelLabel: string | null;
	readonly value?: string;
	readonly secure?: boolean;
	readonly onSubmit: (value: string) => void;
	readonly onClose: () => void;
}

export function PromptDialog({
	title,
	help,
	label,
	confirmLabel,
	cancelLabel,
	value,
	secure = false,
	onSubmit,
	onClose,
}: PromptDialogProps) {
	const { t } = useI18n();
	const palette = useTheme();
	const [typed, setTyped] = useState("");
	const shown = value ?? typed;
	const submit = () => {
		if (shown.trim() !== "") {
			onSubmit(shown);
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
						{help}
					</AppText>
					{value === undefined ? (
						<View style={{ alignItems: "center" }}>
							<CredentialField
								label={label}
								placeholder={label}
								value={typed}
								onChange={setTyped}
								onSubmit={submit}
								secure={secure}
								autoFocus
							/>
						</View>
					) : (
						<Text
							accessibilityLabel={label}
							selectable
							style={{
								marginTop: 12,
								padding: 12,
								borderRadius: 4,
								borderWidth: 1,
								borderColor: palette.border,
								...fontStyle(),
								fontSize: 16,
								lineHeight: 26,
								textAlign: "center",
								color: palette.text,
							}}
						>
							{value}
						</Text>
					)}
					<View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 24, gap: 8 }}>
						{cancelLabel === null ? null : button(cancelLabel, onClose, false)}
						{button(confirmLabel, submit, true)}
					</View>
				</View>
			</DialogKeys>
		</View>
	);
}
