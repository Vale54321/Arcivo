import { render, screen, within } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, type CreateFolderInput } from '$lib/api';
import { foldersState } from '$lib/state/folders.svelte';
import { createFolder } from '$lib/testing/fixtures';
import Shelf from './+page.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));
vi.mock('$app/state', () => import('$lib/testing/app-state.svelte'));

const house = createFolder({ documentCount: 2 });
const energy = createFolder({
	id: '66666666-6666-4666-8666-666666666666',
	name: 'Strom',
	parentId: house.id,
	documentCount: 3
});
const taxes = createFolder({
	id: '77777777-7777-4777-8777-777777777777',
	name: 'Steuer',
	pinned: true
});

describe('shelf', () => {
	const getFolders = vi.spyOn(api, 'getFolders');
	const createFolderRequest = vi.spyOn(api, 'createFolder');

	beforeEach(() => {
		vi.resetAllMocks();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		vi.spyOn(api, 'getDocumentPage').mockResolvedValue({ items: [], total: 4, nextCursor: null });
		createFolderRequest.mockImplementation(async (input: CreateFolderInput) =>
			createFolder({ id: '88888888-8888-4888-8888-888888888888', name: input.name })
		);
		foldersState.reset();
	});

	it('shows pinned folders first, with the documents of the folders below', async () => {
		getFolders.mockResolvedValue([house, energy, taxes]);
		await foldersState.load();
		render(Shelf);

		const tiles = within(screen.getByRole('list', { name: 'Ordner' })).getAllByRole('link');
		expect(tiles.map((tile) => tile.title)).toEqual(['Steuer', 'Haus']);
		expect(tiles[0].textContent).toContain('Leer');
		expect(tiles[1].textContent).toContain('5 Dokumente');
		expect(
			screen.getByRole('link', { name: /4 Dokumente sind noch nicht/ }).getAttribute('href')
		).toBe('/documents/?unfiled=true');
	});

	it('suggests folders, but creates only the chosen one', async () => {
		getFolders.mockResolvedValue([]);
		await foldersState.load();
		render(Shelf);
		expect(createFolderRequest).not.toHaveBeenCalled();

		await userEvent.click(screen.getByRole('button', { name: 'Ordner „Wohnung“ anlegen' }));

		expect(await screen.findByTitle('Wohnung')).toBeTruthy();
		expect(createFolderRequest.mock.calls).toEqual([[{ name: 'Wohnung', color: 'blue' }]]);
		expect(screen.queryByRole('button', { name: 'Ordner „Wohnung“ anlegen' })).toBeNull();
	});

	it('reports a name that is already used', async () => {
		getFolders.mockResolvedValue([house]);
		await foldersState.load();
		createFolderRequest.mockRejectedValue(new ApiError(409, 'Exists'));
		render(Shelf);

		await userEvent.click(screen.getByRole('button', { name: 'Neuer Ordner' }));
		await userEvent.type(screen.getByLabelText('Name'), 'Haus{Enter}');

		expect(await screen.findByText('Diesen Ordner gibt es hier schon.')).toBeTruthy();
	});

	it('does not claim that there are no folders when they cannot be loaded', async () => {
		getFolders.mockRejectedValueOnce(new ApiError(500, 'Kaputt')).mockResolvedValue([house]);
		await foldersState.load();
		render(Shelf);

		expect(screen.getByRole('alert').textContent).toContain('nicht geladen');
		expect(screen.queryByText('Lege deinen ersten Ordner an')).toBeNull();
		await userEvent.click(screen.getByRole('button', { name: 'Erneut versuchen' }));
		expect(await screen.findByTitle('Haus')).toBeTruthy();
	});
});
