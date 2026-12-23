import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ConfirmDialog from './ConfirmDialog.svelte';

describe('ConfirmDialog', () => {
	const onConfirm = vi.fn();
	const onCancel = vi.fn();
	const props = {
		open: true,
		title: 'Dokument löschen',
		message: 'Wirklich?',
		onConfirm,
		onCancel
	};

	beforeEach(() => vi.resetAllMocks());

	it('confirms or cancels', async () => {
		render(ConfirmDialog, props);
		expect(screen.getByRole('dialog', { name: 'Dokument löschen' }).textContent).toContain(
			'Wirklich?'
		);

		await userEvent.click(screen.getByRole('button', { name: 'Löschen' }));
		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(onCancel).not.toHaveBeenCalled();

		await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
		await userEvent.keyboard('{Escape}');
		expect(onCancel).toHaveBeenCalledTimes(2);
		expect(onConfirm).toHaveBeenCalledTimes(1);
	});

	it('cannot be closed or confirmed again while it is working', async () => {
		render(ConfirmDialog, { ...props, loading: true });

		await userEvent.click(screen.getByRole('button', { name: /Löschen/ }));
		await userEvent.click(screen.getByRole('button', { name: 'Abbrechen' }));
		await userEvent.keyboard('{Escape}');

		expect(onConfirm).not.toHaveBeenCalled();
		expect(onCancel).not.toHaveBeenCalled();
	});
});
