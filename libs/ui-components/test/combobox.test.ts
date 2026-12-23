import { render, screen } from '@testing-library/svelte';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Combobox } from '../src/index';

const groups = [
  {
    heading: 'Fruit',
    items: [
      { id: 'apple', label: 'Apple', subtitle: 'red' },
      { id: 'banana', label: 'Banana', subtitle: 'yellow' },
    ],
  },
  { heading: 'Vegetables', items: [{ id: 'carrot', label: 'Carrot' }] },
];

describe('Combobox', () => {
  const onChange = vi.fn();
  const trigger = () => screen.getAllByRole('button')[0];
  const options = () => screen.queryAllByRole('option').map((option) => option.textContent?.trim());
  const option = (name: RegExp) => screen.getByRole('option', { name });

  beforeEach(() => onChange.mockReset());

  it('selects one option and closes', async () => {
    render(Combobox, { groups, value: null, onChange, placeholder: 'Choose' });
    expect(trigger().textContent).toContain('Choose');
    expect(options()).toEqual([]);

    await userEvent.click(trigger());
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(options()).toHaveLength(3);
    await userEvent.click(option(/Banana/));

    expect(onChange.mock.calls).toEqual([['banana']]);
    expect(options()).toEqual([]);
  });

  it('shows the selected option', async () => {
    render(Combobox, { groups, value: 'banana', onChange });
    expect(trigger().textContent).toContain('Banana');

    await userEvent.click(trigger());

    expect(option(/Banana/).getAttribute('aria-selected')).toBe('true');
    expect(option(/Apple/).getAttribute('aria-selected')).toBe('false');
  });

  it('adds and removes options in multiple mode and stays open', async () => {
    const { rerender } = render(Combobox, { groups, value: ['apple'], onChange, multiple: true });

    await userEvent.click(trigger());
    await userEvent.click(option(/Carrot/));
    expect(onChange).toHaveBeenLastCalledWith(['apple', 'carrot']);

    await rerender({ value: ['apple', 'carrot'] });
    expect(trigger().textContent).toContain('2 ausgewählt');
    await userEvent.click(option(/Apple/));
    expect(onChange).toHaveBeenLastCalledWith(['carrot']);
  });

  it('searches in labels and subtitles', async () => {
    render(Combobox, { groups, value: null, onChange, searchable: true });
    await userEvent.click(trigger());
    const search = screen.getByRole('searchbox');

    await userEvent.type(search, ' YELLOW ');
    expect(options()).toEqual([expect.stringContaining('Banana')]);
    expect(screen.queryByText('Vegetables')).toBeNull();

    await userEvent.clear(search);
    await userEvent.type(search, 'pear');
    expect(options()).toEqual([]);
    expect(screen.getByText('Keine Treffer')).toBeTruthy();
  });

  it('limits the options but always shows selected ones first if asked to', async () => {
    render(Combobox, {
      groups,
      value: 'banana',
      onChange,
      maxVisibleItems: 1,
      selectedFirst: true,
    });

    await userEvent.click(trigger());

    expect(options()).toEqual([
      expect.stringContaining('Banana'),
      expect.stringContaining('Apple'),
    ]);
  });

  it.each([
    [false, 'apple', null],
    [true, ['apple'], []],
  ])('clears the selection (multiple: %s)', async (multiple, value, cleared) => {
    render(Combobox, { groups, value, onChange, multiple });

    await userEvent.click(trigger());
    await userEvent.click(screen.getByRole('button', { name: 'Auswahl entfernen' }));

    expect(onChange.mock.calls).toEqual([[cleared]]);
  });

  it('hides the clear button when a value is required', async () => {
    render(Combobox, { groups, value: 'apple', onChange, allowClear: false });

    await userEvent.click(trigger());

    expect(screen.queryByRole('button', { name: 'Auswahl entfernen' })).toBeNull();
  });

  it('closes with Escape and with a click outside', async () => {
    render(Combobox, { groups, value: null, onChange });

    await userEvent.click(trigger());
    await userEvent.keyboard('{Escape}');
    expect(options()).toEqual([]);

    await userEvent.click(trigger());
    expect(options()).toHaveLength(3);
    await userEvent.click(document.body);
    expect(options()).toEqual([]);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('does not open when it is disabled', async () => {
    render(Combobox, { groups, value: null, onChange, disabled: true });

    await userEvent.click(trigger());

    expect(options()).toEqual([]);
  });
});
