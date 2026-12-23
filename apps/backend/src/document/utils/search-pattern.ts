/** Builds an ILIKE pattern that finds the term as it is, including `%` and `_`. */
export const containsPattern = (term: string): string =>
  `%${term.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
