import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, setAccessToken } from '$lib/auth';
import { ApiError, ArcivoApi } from './client';

const validUser = {
	id: '11111111-1111-4111-8111-111111111111',
	email: 'ada@example.com',
	displayName: 'Ada Lovelace',
	isAdmin: false,
	hasPassword: true,
	identityProviders: [],
	pictureUrl: null,
	adminManagedBy: null,
	createdAt: '2026-08-01T00:00:00.000Z',
	updatedAt: '2026-08-02T00:00:00.000Z'
};
const uploadResult = { status: 'created', id: validUser.id };

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
	return new Response(JSON.stringify(body), {
		status: 200,
		headers: { 'content-type': 'application/json' },
		...init
	});
}

describe(ArcivoApi.name, () => {
	const fetcher = vi.fn<typeof fetch>();
	const client = new ArcivoApi({
		baseUrl: 'https://example.test/api/',
		fetch: fetcher,
		accessToken: () => 'token'
	});

	function lastRequest() {
		const [url, init] = fetcher.mock.lastCall!;
		return { url, method: init?.method, body: init?.body, headers: new Headers(init?.headers) };
	}

	beforeEach(() => fetcher.mockReset());
	afterEach(() => localStorage.clear());

	it('parses a representative contract response', async () => {
		fetcher.mockResolvedValue(jsonResponse(validUser));

		await expect(client.getCurrentUser()).resolves.toEqual(validUser);
	});

	it('rejects malformed JSON responses at the network boundary', async () => {
		fetcher.mockResolvedValue(jsonResponse({ ...validUser, createdAt: 'not-a-date' }));

		await expect(client.getCurrentUser()).rejects.toThrow();
	});

	it('sends the access token only when there is one', async () => {
		fetcher.mockImplementation(async () => jsonResponse(validUser));

		await client.getCurrentUser();
		expect(lastRequest().url).toBe('https://example.test/api/v1/users/me');
		expect(lastRequest().headers.get('authorization')).toBe('Bearer token');

		await new ArcivoApi({ fetch: fetcher, accessToken: () => null }).getCurrentUser();
		expect(lastRequest().headers.has('authorization')).toBe(false);
	});

	it('sends the login as JSON', async () => {
		fetcher.mockResolvedValue(jsonResponse({ accessToken: 'new-token' }));

		await expect(client.login('ada@example.com', 'secret')).resolves.toEqual({
			accessToken: 'new-token'
		});

		const { method, body, headers } = lastRequest();
		expect(method).toBe('POST');
		expect(headers.get('content-type')).toBe('application/json');
		expect(JSON.parse(body as string)).toEqual({ email: 'ada@example.com', password: 'secret' });
	});

	it('escapes values in the address', async () => {
		fetcher.mockImplementation(async () => jsonResponse([]));
		await client.searchDocuments('Müller & Söhne?');
		expect(lastRequest().url).toBe(
			'https://example.test/api/v1/document/search?q=M%C3%BCller+%26+S%C3%B6hne%3F'
		);

		fetcher.mockImplementation(async () => new Response(null, { status: 204 }));
		await client.deleteDocument('../users/1');
		expect(lastRequest().url).toBe('https://example.test/api/v1/document/..%2Fusers%2F1');
		expect(client.downloadUrl('a/b')).toBe('https://example.test/api/v1/document/a%2Fb/file');
	});

	it('uses different requests for the trash and permanent deletion', async () => {
		fetcher.mockImplementation(async () => new Response(null, { status: 204 }));
		const requests: unknown[] = [];
		for (const action of [
			() => client.deleteDocument('1'),
			() => client.restoreDocument('1'),
			() => client.deleteDocumentPermanently('1')
		]) {
			await action();
			requests.push([lastRequest().method, lastRequest().url]);
		}

		expect(requests).toEqual([
			['DELETE', 'https://example.test/api/v1/document/1'],
			['POST', 'https://example.test/api/v1/document/trash/1/restore'],
			['DELETE', 'https://example.test/api/v1/document/trash/1']
		]);
	});

	it('expects no content where the API promises none', async () => {
		fetcher.mockResolvedValue(jsonResponse({}));

		await expect(client.deleteDocument('1')).rejects.toThrow('Expected an empty response');
	});

	it('returns downloads as a blob', async () => {
		fetcher.mockResolvedValue(new Response('content'));

		const blob = await client.downloadOriginal('1');

		expect(await blob.text()).toBe('content');
	});

	describe('errors', () => {
		it.each([
			[{ message: 'Not found' }, 'Not found'],
			[{ message: ['Too short', 'Too simple'] }, 'Too short, Too simple'],
			[{ unexpected: true }, 'Bad Request']
		])('reads the message from %j', async (body, message) => {
			fetcher.mockResolvedValue(jsonResponse(body, { status: 400, statusText: 'Bad Request' }));

			const error = await client.getCurrentUser().catch((cause: unknown) => cause);

			expect(error).toBeInstanceOf(ApiError);
			expect(error).toMatchObject({ status: 400, message, payload: body });
		});

		it('always has a message, also without a status text as in HTTP/2', async () => {
			fetcher.mockImplementation(async () => new Response('<html>', { status: 502 }));
			await expect(client.getCurrentUser()).rejects.toThrow('Unbekannter Fehler');

			fetcher.mockResolvedValue(jsonResponse({ message: '', error: 'Conflict' }, { status: 409 }));
			await expect(client.getCurrentUser()).rejects.toThrow('Conflict');
		});

		it('copes with errors that are not JSON', async () => {
			fetcher.mockResolvedValue(new Response('<html>', { status: 502, statusText: 'Bad Gateway' }));

			await expect(client.getCurrentUser()).rejects.toMatchObject({
				status: 502,
				message: 'Bad Gateway'
			});
		});

		it.each([
			['JSON', () => client.getCurrentUser()],
			['empty', () => client.deleteDocument('1')],
			['file', () => client.downloadArchive('1')]
		])('signs out when a request for a %s response is unauthorized', async (_type, send) => {
			setAccessToken('expired');
			fetcher.mockResolvedValue(jsonResponse({ message: 'Unauthorized' }, { status: 401 }));

			await expect(send()).rejects.toMatchObject({ status: 401 });

			expect(getAccessToken()).toBeNull();
		});

		it('stays signed in after other errors', async () => {
			setAccessToken('valid');
			fetcher.mockResolvedValue(jsonResponse({ message: 'Forbidden' }, { status: 403 }));

			await expect(client.getUsers()).rejects.toMatchObject({ status: 403 });

			expect(getAccessToken()).toBe('valid');
		});
	});

	describe('upload', () => {
		const file = new File(['content'], 'Büro.pdf', { lastModified: Date.UTC(2026, 7, 1) });

		it('sends the file, its name, its checksum and its date', async () => {
			fetcher.mockResolvedValue(jsonResponse(uploadResult));

			await expect(client.uploadDocument(file, { checksum: 'abc' })).resolves.toEqual(uploadResult);

			const { headers, body } = lastRequest();
			expect(headers.get('x-arcivo-checksum')).toBe('abc');
			expect(headers.get('x-arcivo-filename')).toBe('B%C3%BCro.pdf');
			expect((body as FormData).get('fileCreatedAt')).toBe('2026-08-01T00:00:00.000Z');
			expect((body as FormData).get('documentData')).toBeInstanceOf(File);
		});

		describe('with progress', () => {
			class FakeRequest extends EventTarget {
				static last?: FakeRequest;
				readonly upload = new EventTarget();
				readonly headers: Record<string, string> = {};
				status = 0;
				statusText = '';
				responseText = '';
				open = vi.fn();
				send = vi.fn();
				abort = vi.fn(() => this.dispatchEvent(new Event('abort')));

				constructor() {
					super();
					FakeRequest.last = this;
				}

				setRequestHeader(name: string, value: string) {
					this.headers[name] = value;
				}

				answer(status: number, body: unknown) {
					this.status = status;
					this.responseText = JSON.stringify(body);
					this.dispatchEvent(new Event('load'));
				}
			}

			/** The upload starts after the session was renewed, if that is needed. */
			async function sentRequest(): Promise<FakeRequest> {
				await vi.waitFor(() => expect(FakeRequest.last?.send).toHaveBeenCalled());
				return FakeRequest.last!;
			}

			beforeEach(() => {
				FakeRequest.last = undefined;
				vi.stubGlobal('XMLHttpRequest', FakeRequest);
			});
			afterEach(() => vi.unstubAllGlobals());

			it('reports the progress and the result', async () => {
				const onProgress = vi.fn();
				const upload = client.uploadDocument(file, { checksum: 'abc', onProgress });
				const request = await sentRequest();

				request.upload.dispatchEvent(
					new ProgressEvent('progress', { lengthComputable: true, loaded: 1, total: 3 })
				);
				request.upload.dispatchEvent(new ProgressEvent('progress', { loaded: 2 }));
				request.answer(201, uploadResult);

				await expect(upload).resolves.toEqual(uploadResult);
				expect(onProgress.mock.calls).toEqual([[33]]);
				expect(request.open).toHaveBeenCalledWith('POST', 'https://example.test/api/v1/document');
				expect(request.headers).toEqual({
					'x-arcivo-checksum': 'abc',
					'x-arcivo-filename': 'B%C3%BCro.pdf',
					Authorization: 'Bearer token'
				});
			});

			it('reports API errors and signs out when unauthorized', async () => {
				setAccessToken('expired');
				// The session is over too, so it cannot be renewed.
				fetcher.mockResolvedValue(jsonResponse({}, { status: 401 }));
				const upload = client.uploadDocument(file, { checksum: 'abc', onProgress: vi.fn() });

				(await sentRequest()).answer(401, { message: 'Unauthorized' });

				await expect(upload).rejects.toMatchObject({ status: 401, message: 'Unauthorized' });
				await vi.waitFor(() => expect(getAccessToken()).toBeNull());
			});

			it('reports a lost connection', async () => {
				const upload = client.uploadDocument(file, { checksum: 'abc', onProgress: vi.fn() });

				(await sentRequest()).dispatchEvent(new Event('error'));

				await expect(upload).rejects.toThrow('Network request failed');
			});

			it('can be cancelled', async () => {
				const controller = new AbortController();
				const upload = client.uploadDocument(file, {
					checksum: 'abc',
					onProgress: vi.fn(),
					signal: controller.signal
				});

				const request = await sentRequest();
				controller.abort();

				await expect(upload).rejects.toMatchObject({ name: 'AbortError' });
				expect(request.abort).toHaveBeenCalledTimes(1);
			});
		});
	});

	describe('when the access token was rejected', () => {
		function createClient(answer: (path: string, refreshed: boolean) => Response) {
			const paths: string[] = [];
			let refreshed = false;
			const client = new ArcivoApi({
				baseUrl: 'https://example.test',
				accessToken: () => 'token',
				fetch: async (input) => {
					const path = new URL(String(input)).pathname;
					paths.push(path);
					const response = answer(path, refreshed);
					if (path === '/v1/auth/refresh') refreshed = response.ok;
					return response;
				}
			});
			return { client, paths };
		}

		it('renews the session once for all requests and repeats them', async () => {
			const { client, paths } = createClient((path, refreshed) => {
				if (path === '/v1/auth/refresh') return jsonResponse({ accessToken: 'new' });
				return refreshed ? jsonResponse(validUser) : jsonResponse({}, { status: 401 });
			});

			await expect(
				Promise.all([client.getCurrentUser(), client.getCurrentUser()])
			).resolves.toEqual([validUser, validUser]);
			expect(paths.filter((path) => path === '/v1/auth/refresh')).toHaveLength(1);
		});

		it('fails without another attempt when the session has ended', async () => {
			const { client, paths } = createClient(() => jsonResponse({}, { status: 401 }));

			await expect(client.getCurrentUser()).rejects.toMatchObject({ status: 401 });
			expect(paths).toEqual(['/v1/users/me', '/v1/auth/refresh']);
		});

		it('does not repeat the request for another user', async () => {
			const token = (sub: string) => `header.${btoa(JSON.stringify({ sub }))}.signature`;
			const onUserSwitched = vi.fn();
			const paths: string[] = [];
			const client = new ArcivoApi({
				baseUrl: 'https://example.test',
				accessToken: () => token('ada'),
				onUserSwitched,
				fetch: async (input) => {
					paths.push(new URL(String(input)).pathname);
					return paths.length === 2
						? jsonResponse({ accessToken: token('mallory') })
						: jsonResponse({}, { status: 401 });
				}
			});

			await expect(client.getCurrentUser()).rejects.toMatchObject({ status: 401 });
			expect(paths).toEqual(['/v1/users/me', '/v1/auth/refresh']);
			expect(onUserSwitched).toHaveBeenCalledTimes(1);
			expect(getAccessToken()).toBe(token('mallory'));
		});

		it('tells an unreachable server from an ended session', async () => {
			const { client } = createClient(() => jsonResponse({}, { status: 503 }));
			await expect(client.refreshSession()).resolves.toBe('unavailable');
		});
	});
});
