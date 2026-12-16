import { useEffect, useRef } from "react";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from "react-native";

export interface Span {
	readonly top: number;
	readonly height: number;
}

export function revealDistance(frame: Span, row: Span): number {
	const above = row.top - frame.top;
	const below = row.top + row.height - (frame.top + frame.height);
	return above < 0 ? above : Math.max(0, Math.min(above, below));
}

export function useReveal(key: string | null) {
	const frame = useRef<View>(null);
	const row = useRef<View>(null);
	const scroller = useRef<ScrollView>(null);
	const offset = useRef(0);
	useEffect(() => {
		const target = row.current;
		if (target === null) {
			return;
		}
		frame.current!.measureInWindow((_x, top, _width, height) => {
			target.measureInWindow((_left, rowTop, _span, rowHeight) => {
				const distance = revealDistance({ top, height }, { top: rowTop, height: rowHeight });
				if (distance !== 0) {
					scroller.current?.scrollTo({ y: offset.current + distance, animated: false });
				}
			});
		});
	}, [key]);
	return {
		frame,
		row,
		scroller,
		onScroll: ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
			offset.current = nativeEvent.contentOffset.y;
		},
	};
}
