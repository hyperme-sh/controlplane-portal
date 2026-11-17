import { expect, it } from 'vitest';
import { parseRecipeValidation } from './conductor-validation';
const schema = 'hypermesh.conductor.recipe-validation.v1';
it('accepts exact positive and fixed-field refusal contracts', () => {
  expect(parseRecipeValidation(JSON.stringify({ schema, valid: true, field: '' })).valid).toBe(true);
  expect(parseRecipeValidation(JSON.stringify({ schema, valid: false, field: 'cheap-context' })).field).toBe('cheap-context');
});
it('rejects contradictory, private and oversized responses', () => {
  for (const value of [{ schema, valid: true, field: 'cheap-model' }, { schema, valid: false, field: '' }, { schema, valid: false, field: 'unknown' }, { schema, valid: true, field: '', error: 'private' }]) expect(() => parseRecipeValidation(JSON.stringify(value))).toThrow();
  expect(() => parseRecipeValidation(' '.repeat(4097))).toThrow();
});
