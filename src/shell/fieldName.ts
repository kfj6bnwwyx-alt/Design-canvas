/** A CSS property as a person would say it, for a field whose label is an abbreviation: `padding-top` is "Padding top". */
export function fieldName(prop: string): string {
  const words = prop.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
