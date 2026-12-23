import { containsPattern } from '../utils/search-pattern';

describe(containsPattern.name, () => {
  it.each([
    ['Strom', '%Strom%'],
    ['100%', '%100\\%%'],
    ['a_b', '%a\\_b%'],
    ['C:\\x', '%C:\\\\x%'],
  ])('finds %s as it is', (term, pattern) => {
    expect(containsPattern(term)).toBe(pattern);
  });
});
