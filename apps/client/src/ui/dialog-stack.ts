const open: object[] = [];

export const dialogStack = {
	push(dialog: object): () => void {
		open.push(dialog);
		return () => {
			open.splice(open.lastIndexOf(dialog), 1);
		};
	},
	isTop: (dialog: object): boolean => open.at(-1) === dialog,
	isEmpty: (): boolean => open.length === 0,
};
