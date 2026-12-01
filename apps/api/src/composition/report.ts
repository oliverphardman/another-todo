export function reportToStderr(message: string): void {
	process.stderr.write(`${message}\n`);
}
