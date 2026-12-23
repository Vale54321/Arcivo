import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Input } from '../src/index';

describe('Input', () => {
  it('connects the label with the field', async () => {
    render(Input, { label: 'Name', value: '' });

    await userEvent.type(screen.getByLabelText('Name'), 'Ada');

    expect(screen.getByLabelText<HTMLInputElement>('Name').value).toBe('Ada');
  });

  it('gives each field its own id', () => {
    render(Input, { label: 'First' });
    render(Input, { label: 'Second' });

    expect(screen.getByLabelText('First').id).not.toBe(screen.getByLabelText('Second').id);
  });

  it('shows and hides a password', async () => {
    render(Input, { label: 'Password', type: 'password', value: 'secret' });
    const field = screen.getByLabelText<HTMLInputElement>('Password');
    expect(field.type).toBe('password');

    await userEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field.type).toBe('text');
    expect(field.value).toBe('secret');

    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field.type).toBe('password');
  });

  it('can do without the password button', () => {
    render(Input, { label: 'Password', type: 'password', passwordToggle: false });

    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the error instead of the hint', async () => {
    const { rerender } = render(Input, { label: 'Name', hint: 'Your full name' });
    expect(screen.getByText('Your full name')).toBeTruthy();
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBeNull();

    await rerender({ error: 'Name is missing' });

    expect(screen.getByText('Name is missing')).toBeTruthy();
    expect(screen.queryByText('Your full name')).toBeNull();
    expect(screen.getByLabelText('Name').getAttribute('aria-invalid')).toBe('true');
  });

  it('is a search field in the search variant', () => {
    render(Input, { variant: 'search' });

    expect(screen.getByRole('searchbox')).toBeTruthy();
  });
});
