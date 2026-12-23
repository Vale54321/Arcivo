import { api, type CreateTagInput, type Tag, type UpdateTagInput } from '$lib/api';

function sorted(tags: Tag[]): Tag[] {
	return [...tags].sort((left, right) => left.name.localeCompare(right.name, 'de'));
}

/** The tags of the user, shared by all places that show or assign them. */
class TagsState {
	all = $state.raw<Tag[]>([]);
	loaded = $state(false);
	private generation = 0;

	/** Loads the tags again, because the document counts change with every assignment. */
	async load(): Promise<void> {
		const generation = this.generation;
		const tags = await api.getTags();
		// The user may have logged out in the meantime.
		if (generation !== this.generation) return;
		this.all = sorted(tags);
		this.loaded = true;
	}

	async create(input: CreateTagInput): Promise<Tag> {
		const tag = await api.createTag(input);
		this.all = sorted([...this.all.filter(({ id }) => id !== tag.id), tag]);
		return tag;
	}

	async update(id: string, input: UpdateTagInput): Promise<Tag> {
		const tag = await api.updateTag(id, input);
		this.all = sorted(this.all.map((entry) => (entry.id === id ? tag : entry)));
		return tag;
	}

	async remove(id: string): Promise<void> {
		await api.deleteTag(id);
		this.all = this.all.filter((entry) => entry.id !== id);
	}

	find(id: string): Tag | undefined {
		return this.all.find((tag) => tag.id === id);
	}

	reset(): void {
		this.generation += 1;
		this.all = [];
		this.loaded = false;
	}
}

export const tagsState = new TagsState();
