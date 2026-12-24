import { get } from 'svelte/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EventStreamClient } from './client';

const documentId = '11111111-1111-4111-8111-111111111111';
const event = {
	id: '22222222-2222-4222-8222-222222222222',
	type: 'document.thumbnail.generated',
	occurredAt: '2026-08-01T00:00:00.000Z',
	data: { documentId }
} as const;
const frame = `id: 1\ndata: ${JSON.stringify(event)}\n\n`;

describe(EventStreamClient.name, () => {
	const fetcher = vi.fn<typeof fetch>();
	let token: string | null;
	let client: EventStreamClient;
	let stream: ReadableStreamDefaultController<Uint8Array>;

	function openStream(): Response {
		return new Response(new ReadableStream({ start: (controller) => void (stream = controller) }));
	}

	async function send(text: string) {
		stream.enqueue(new TextEncoder().encode(text));
		await vi.advanceTimersByTimeAsync(0);
	}

	async function connect() {
		client.connect();
		await vi.advanceTimersByTimeAsync(0);
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.stubGlobal('fetch', fetcher);
		vi.spyOn(console, 'warn').mockImplementation(() => {});
		vi.spyOn(console, 'error').mockImplementation(() => {});
		fetcher.mockReset().mockImplementation(async () => openStream());
		token = 'token';
		client = new EventStreamClient('/events', async () => token);
	});

	afterEach(() => {
		client.disconnect();
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
		vi.useRealTimers();
	});

	it('connects once with the access token', async () => {
		await connect();
		await connect();

		expect(get(client.status)).toBe('open');
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(fetcher).toHaveBeenCalledWith(
			'/events',
			expect.objectContaining({
				headers: { Accept: 'text/event-stream', Authorization: 'Bearer token' }
			})
		);
	});

	it('does not connect without a token', async () => {
		token = null;

		await connect();

		expect(fetcher).not.toHaveBeenCalled();
		expect(get(client.status)).toBe('closed');
	});

	it('passes events to their handlers until they unsubscribe', async () => {
		const handler = vi.fn();
		const finishedHandler = vi.fn();
		const anyHandler = vi.fn();
		const unsubscribe = client.on('document.thumbnail.generated', handler);
		client.on('document.processing.finished', finishedHandler);
		client.onAny(anyHandler);
		await connect();

		await send(frame);
		expect(handler).toHaveBeenCalledWith({ documentId }, event);

		unsubscribe();
		await send(frame);
		expect(handler).toHaveBeenCalledTimes(1);
		expect(anyHandler).toHaveBeenCalledTimes(2);
		expect(finishedHandler).not.toHaveBeenCalled();
	});

	it('puts events together that arrive in pieces and separates those that arrive at once', async () => {
		const handler = vi.fn();
		client.onAny(handler);
		await connect();

		await send(frame.slice(0, 40));
		await send(frame.slice(40, -1));
		expect(handler).not.toHaveBeenCalled();
		await send('\n');
		expect(handler).toHaveBeenCalledTimes(1);

		await send(frame + frame.replaceAll('\n', '\r\n'));
		expect(handler).toHaveBeenCalledTimes(3);
	});

	it('ignores heartbeats and malformed events', async () => {
		const handler = vi.fn();
		client.onAny(handler);
		await connect();

		await send('event: heartbeat\ndata: {"occurredAt":"2026-08-01T00:00:00.000Z"}\n\n');
		expect(console.warn).not.toHaveBeenCalled();
		await send('data: {broken\n\n');
		await send('data: {"type":"unknown"}\n\n');
		expect(console.warn).toHaveBeenCalledTimes(2);
		expect(handler).not.toHaveBeenCalled();

		await send(frame);
		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('keeps going when a handler fails', async () => {
		const handler = vi.fn();
		client.on('document.thumbnail.generated', () => {
			throw new Error('broken handler');
		});
		client.on('document.thumbnail.generated', handler);
		await connect();

		await send(frame);

		expect(handler).toHaveBeenCalledTimes(1);
	});

	it('reconnects when the server closes the connection', async () => {
		await connect();

		stream.close();
		await vi.advanceTimersByTimeAsync(0);
		expect(get(client.status)).toBe('reconnecting');

		await vi.advanceTimersByTimeAsync(1_000);
		expect(fetcher).toHaveBeenCalledTimes(2);
		expect(get(client.status)).toBe('open');
	});

	it('waits longer after each failed attempt, but at most ten seconds', async () => {
		fetcher.mockRejectedValue(new TypeError('network error'));
		await connect();

		for (const [index, delay] of [1_000, 2_000, 4_000, 8_000, 10_000, 10_000].entries()) {
			await vi.advanceTimersByTimeAsync(delay - 1);
			expect(fetcher).toHaveBeenCalledTimes(index + 1);
			await vi.advanceTimersByTimeAsync(1);
			expect(fetcher).toHaveBeenCalledTimes(index + 2);
		}
	});

	it.each([401, 403])('does not reconnect after status %i', async (status) => {
		fetcher.mockResolvedValue(new Response(null, { status }));

		await connect();
		await vi.advanceTimersByTimeAsync(60_000);

		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(get(client.status)).toBe('closed');
	});

	it('stays disconnected until it is connected again', async () => {
		fetcher.mockRejectedValueOnce(new TypeError('network error'));
		await connect();

		client.disconnect();
		await vi.advanceTimersByTimeAsync(60_000);
		expect(fetcher).toHaveBeenCalledTimes(1);
		expect(get(client.status)).toBe('closed');

		await connect();
		expect(get(client.status)).toBe('open');
	});
});
