import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDocument } from '$lib/testing/fixtures';
import DocumentContextMenu from './DocumentContextMenu.svelte';

describe('DocumentContextMenu', () => {
	const doc = createDocument();
	const actions = {
		onClose: vi.fn(),
		onOpenArchive: vi.fn(),
		onDownloadArchive: vi.fn(),
		onDownloadOriginal: vi.fn(),
		onOpenInfo: vi.fn(),
		onChooseFolder: vi.fn(),
		onDelete: vi.fn()
	};
	const menu = () => screen.getByRole('menu', { name: 'Aktionen für Rechnung.pdf' });

	beforeEach(() => vi.resetAllMocks());

	it('is hidden without a document', () => {
		render(DocumentContextMenu, { state: null, ...actions });

		expect(screen.queryByRole('menu')).toBeNull();
	});

	it.each([
		['Archiv öffnen', 'onOpenArchive'],
		['Original herunterladen', 'onDownloadOriginal'],
		['Archivversion herunterladen', 'onDownloadArchive'],
		['In Ordner legen', 'onChooseFolder'],
		['Information', 'onOpenInfo'],
		['Löschen', 'onDelete']
	] as const)('closes and runs only the action "%s"', async (name, action) => {
		render(DocumentContextMenu, { state: { x: 10, y: 20, doc }, ...actions });

		await userEvent.click(screen.getByRole('menuitem', { name }));

		const called = Object.entries(actions).filter(([, handler]) => handler.mock.calls.length > 0);
		expect(called.map(([key]) => key)).toEqual(['onClose', action]);
		expect(actions[action]).toHaveBeenCalledWith(doc);
	});

	it('opens at the pointer but stays inside of the window', async () => {
		const { rerender } = render(DocumentContextMenu, { state: { x: 10, y: 20, doc }, ...actions });
		expect([menu().style.left, menu().style.top]).toEqual(['10px', '20px']);

		await rerender({ state: { x: window.innerWidth, y: window.innerHeight, doc } });
		expect(parseInt(menu().style.left)).toBeLessThan(window.innerWidth - 176);
		expect(parseInt(menu().style.top)).toBeLessThan(window.innerHeight - 4 * 40);
	});
});
