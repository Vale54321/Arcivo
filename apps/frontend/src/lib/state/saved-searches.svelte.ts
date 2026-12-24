import {
	api,
	type CreateSavedSearchInput,
	type SavedSearch,
	type UpdateSavedSearchInput
} from '$lib/api';

function sorted(searches: SavedSearch[]): SavedSearch[] {
	return [...searches].sort((left, right) => left.name.localeCompare(right.name, 'de'));
}

/** The saved searches of the user. People see them as folders. */
class SavedSearchesState {
	all = $state.raw<SavedSearch[]>([]);
	loaded = $state(false);
	pinned = $derived(this.all.filter(({ pinned }) => pinned));
	private generation = 0;

	async load(): Promise<void> {
		const generation = this.generation;
		const searches = await api.getSavedSearches();
		// The user may have logged out in the meantime.
		if (generation !== this.generation) return;
		this.all = sorted(searches);
		this.loaded = true;
	}

	async create(input: CreateSavedSearchInput): Promise<SavedSearch> {
		const search = await api.createSavedSearch(input);
		this.all = sorted([...this.all.filter(({ id }) => id !== search.id), search]);
		return search;
	}

	async update(id: string, input: UpdateSavedSearchInput): Promise<void> {
		const search = await api.updateSavedSearch(id, input);
		this.all = sorted(this.all.map((entry) => (entry.id === id ? search : entry)));
	}

	async remove(id: string): Promise<void> {
		await api.deleteSavedSearch(id);
		this.all = this.all.filter((entry) => entry.id !== id);
	}

	reset(): void {
		this.generation += 1;
		this.all = [];
		this.loaded = false;
	}
}

export const savedSearches = new SavedSearchesState();
