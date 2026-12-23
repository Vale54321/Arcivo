import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { polyfillReadableStreamAsyncIterator } from './readable-stream-async-iterator';

const prototype = ReadableStream.prototype;
const KEYS = ['values', Symbol.asyncIterator] as const;

function streamOf(chunks: number[], cancel?: () => void): ReadableStream<number> {
	return new ReadableStream({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(chunk);
			if (!cancel) controller.close();
		},
		cancel
	});
}

describe(polyfillReadableStreamAsyncIterator.name, () => {
	const native = KEYS.map((key) => Object.getOwnPropertyDescriptor(prototype, key)!);

	beforeEach(() => {
		// Simulates Safari before version 27.
		for (const key of KEYS) Reflect.deleteProperty(prototype, key);
	});

	afterEach(() => {
		KEYS.forEach((key, index) => Object.defineProperty(prototype, key, native[index]));
	});

	it('reads all chunks and releases the stream', async () => {
		expect(Symbol.asyncIterator in prototype).toBe(false);
		polyfillReadableStreamAsyncIterator();

		const stream = streamOf([1, 2, 3]);
		const chunks: number[] = [];
		for await (const chunk of stream) chunks.push(chunk);

		expect(chunks).toEqual([1, 2, 3]);
		expect(stream.locked).toBe(false);
	});

	it('cancels the stream when the loop is left early', async () => {
		polyfillReadableStreamAsyncIterator();

		const cancel = vi.fn();
		const stream = streamOf([1, 2], cancel);
		for await (const chunk of stream) {
			expect(chunk).toBe(1);
			break;
		}

		expect(cancel).toHaveBeenCalledOnce();
		expect(stream.locked).toBe(false);
	});

	it('passes on stream errors', async () => {
		polyfillReadableStreamAsyncIterator();

		const stream = new ReadableStream<number>({
			start: (controller) => controller.error(new Error('broken'))
		});
		const read = async () => {
			for await (const chunk of stream) void chunk;
		};

		await expect(read()).rejects.toThrow('broken');
		expect(stream.locked).toBe(false);
	});

	it('keeps a native implementation', () => {
		KEYS.forEach((key, index) => Object.defineProperty(prototype, key, native[index]));
		polyfillReadableStreamAsyncIterator();

		expect(Object.getOwnPropertyDescriptor(prototype, Symbol.asyncIterator)).toEqual(native[1]);
	});
});
