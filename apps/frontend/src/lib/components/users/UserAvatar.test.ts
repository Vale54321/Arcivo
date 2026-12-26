import { fireEvent, render } from '@testing-library/svelte';
import { describe, expect, it } from 'vitest';
import UserAvatar from './UserAvatar.svelte';

const pictureUrl = 'https://id.example.com/ada.png';

describe('UserAvatar', () => {
	it.each([
		['Ada Lovelace', 'AL'],
		['ada', 'AD']
	])('shows the initials of %s without a picture', (name, initials) => {
		const { container } = render(UserAvatar, { name });

		expect(container.textContent?.trim()).toBe(initials);
		expect(container.querySelector('img')).toBeNull();
	});

	it('shows the initials when the picture cannot be loaded, until there is a new one', async () => {
		const { container, rerender } = render(UserAvatar, { name: 'Ada Lovelace', pictureUrl });
		expect(container.querySelector('img')?.src).toBe(pictureUrl);
		expect(container.textContent?.trim()).toBe('');

		await fireEvent.error(container.querySelector('img')!);
		expect(container.querySelector('img')).toBeNull();
		expect(container.textContent?.trim()).toBe('AL');

		await rerender({ pictureUrl: `${pictureUrl}?new` });
		expect(container.querySelector('img')?.src).toBe(`${pictureUrl}?new`);
	});
});
