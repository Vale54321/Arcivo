import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { ActionItem, Header, NavItem } from '../src/index';

describe('NavItem', () => {
  it('is a link when it has a target', () => {
    render(NavItem, { label: 'Documents', href: '/documents', active: true });
    const link = screen.getByRole('link', { name: 'Documents' });

    expect(link.getAttribute('href')).toBe('/documents');
    expect(link.getAttribute('aria-current')).toBe('page');
  });

  it('is a button without a target', async () => {
    const onclick = vi.fn();
    render(NavItem, { label: 'Documents', onclick });
    const button = screen.getByRole('button', { name: 'Documents' });

    await userEvent.click(button);

    expect(onclick).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('aria-current')).toBeNull();
  });

  it('is neither when it is disabled', () => {
    render(NavItem, { label: 'Tags', href: '/tags', disabled: true, badge: 'Soon' });

    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByText('Soon')).toBeTruthy();
  });
});

describe('ActionItem', () => {
  it('runs its action unless it is disabled', async () => {
    const onclick = vi.fn();
    const { rerender } = render(ActionItem, { label: 'Delete', onclick });

    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onclick).toHaveBeenCalledTimes(1);

    await rerender({ disabled: true });
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onclick).toHaveBeenCalledTimes(1);
  });

  it('prefers rich content over the label', () => {
    const children = createRawSnippet(() => ({ render: () => '<b>Rich</b>' }));
    render(ActionItem, { label: 'Plain', children });

    expect(screen.getByRole('button').textContent?.trim()).toBe('Rich');
  });
});

describe('Header', () => {
  it.each([1, 2] as const)('uses heading level %i', (level) => {
    render(Header, { title: 'Settings', level });

    expect(screen.getByRole('heading', { level, name: 'Settings' })).toBeTruthy();
  });
});
