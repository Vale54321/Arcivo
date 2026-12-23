import { fireEvent, render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal, Overlay } from '../src/index';

const children = createRawSnippet(() => ({ render: () => '<p>Content</p>' }));
const onClose = vi.fn();
const backdrop = () => screen.getByRole('button', { name: 'Details' });

beforeEach(() => onClose.mockReset());

describe('Overlay', () => {
  const props = { ariaLabel: 'Details', onClose, children };

  it('is only visible when it is open', async () => {
    const { rerender } = render(Overlay, { ...props, open: false });
    expect(screen.queryByText('Content')).toBeNull();
    await userEvent.keyboard('{Escape}');
    expect(onClose).not.toHaveBeenCalled();

    await rerender({ open: true });

    expect(screen.getByRole('dialog', { name: 'Details' }).textContent).toContain('Content');
  });

  it('closes with Escape and with a click outside, but not with a click inside', async () => {
    render(Overlay, { ...props, open: true });

    await userEvent.click(screen.getByText('Content'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(backdrop());
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('can stay open until the app closes it', async () => {
    render(Overlay, { ...props, open: true, dismissOnEscape: false, dismissOnBackdrop: false });

    await userEvent.keyboard('{Escape}');
    await userEvent.click(backdrop());

    expect(onClose).not.toHaveBeenCalled();
  });

  it('handles a right click outside only if asked to', async () => {
    const { rerender } = render(Overlay, { ...props, open: true });
    // fireEvent returns false when the browser menu was prevented.
    expect(await fireEvent.contextMenu(backdrop())).toBe(true);
    expect(onClose).not.toHaveBeenCalled();

    await rerender({ dismissOnContextMenu: true });

    expect(await fireEvent.contextMenu(backdrop())).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('Modal', () => {
  it('is a modal dialog with a heading and a footer', () => {
    const footer = createRawSnippet(() => ({ render: () => '<button>Done</button>' }));
    render(Modal, { open: true, title: 'Details', onClose, children, footer });

    const dialog = screen.getByRole('dialog', { name: 'Details' });

    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByRole('heading', { name: 'Details' })).toBeTruthy();
    expect(dialog.contains(screen.getByRole('button', { name: 'Done' }))).toBe(true);
  });

  it('passes on how it may be closed', async () => {
    const props = { open: true, title: 'Details', onClose, children };
    const { rerender } = render(Modal, {
      ...props,
      dismissOnEscape: false,
      dismissOnBackdrop: false,
    });
    await userEvent.keyboard('{Escape}');
    await userEvent.click(backdrop());
    expect(onClose).not.toHaveBeenCalled();

    await rerender({ dismissOnEscape: true, dismissOnBackdrop: true });
    await userEvent.keyboard('{Escape}');
    await userEvent.click(backdrop());
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
