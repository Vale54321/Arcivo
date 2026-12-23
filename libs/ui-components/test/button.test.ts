import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { createRawSnippet } from 'svelte';
import { describe, expect, it, vi } from 'vitest';
import { Button } from '../src/index';

const children = createRawSnippet(() => ({ render: () => '<span>Save</span>' }));

describe('Button', () => {
  it('runs its action and does not submit forms by default', async () => {
    const onclick = vi.fn();
    render(Button, { children, onclick });
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Save' });

    await userEvent.click(button);

    expect(onclick).toHaveBeenCalledTimes(1);
    expect(button.type).toBe('button');
  });

  it('cannot be used twice while it is loading', async () => {
    const onclick = vi.fn();
    render(Button, { children, onclick, loading: true, loadingLabel: 'Saving' });
    const button = screen.getByRole<HTMLButtonElement>('button', { name: /Saving/ });

    await userEvent.click(button);

    expect(onclick).not.toHaveBeenCalled();
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-busy')).toBe('true');
  });

  it('cannot be used when it is disabled', async () => {
    const onclick = vi.fn();
    render(Button, { children, onclick, disabled: true });

    await userEvent.click(screen.getByRole('button'));

    expect(onclick).not.toHaveBeenCalled();
  });
});
