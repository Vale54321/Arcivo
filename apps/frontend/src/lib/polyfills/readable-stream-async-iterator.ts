type IteratorOptions = { preventCancel?: boolean };

/**
 * Adds async iteration (`for await (const chunk of stream)`) to `ReadableStream`.
 *
 * Safari only supports it from version 27. pdf.js relies on it in `getTextContent()`, and neither
 * its modern nor its legacy build includes a polyfill. Does nothing if the browser supports it.
 */
export function polyfillReadableStreamAsyncIterator(
	prototype: object = globalThis.ReadableStream.prototype
): void {
	if (Symbol.asyncIterator in prototype) return;

	function values(
		this: ReadableStream<unknown>,
		{ preventCancel = false }: IteratorOptions = {}
	): AsyncIterableIterator<unknown> {
		return iterate(this.getReader(), preventCancel);
	}

	for (const key of ['values', Symbol.asyncIterator]) {
		Object.defineProperty(prototype, key, { value: values, writable: true, configurable: true });
	}
}

async function* iterate<T>(
	reader: ReadableStreamDefaultReader<T>,
	preventCancel: boolean
): AsyncGenerator<T, void, void> {
	let finished = false;
	try {
		while (true) {
			const result = await reader.read().catch((error: unknown) => {
				finished = true;
				throw error;
			});
			if (result.done) {
				finished = true;
				return;
			}
			yield result.value;
		}
	} finally {
		// Leaving the loop early (break, return, throw) cancels the stream, as the standard requires.
		try {
			if (!finished && !preventCancel) await reader.cancel();
		} finally {
			reader.releaseLock();
		}
	}
}
