import { Field } from './Field.tsx';

/** Its outermost element is Field's, so nothing on a page says which of them are its own. */
export function NameField() {
  return <Field label="Name" />;
}
