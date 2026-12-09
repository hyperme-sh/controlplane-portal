/** Compare own enumerable JSON keys without joining field names into a string. */
export function hasExactKeys(value: object, expected: readonly string[]): boolean {
  return Object.keys(value).length === expected.length &&
    expected.every(key => Object.prototype.propertyIsEnumerable.call(value, key));
}
