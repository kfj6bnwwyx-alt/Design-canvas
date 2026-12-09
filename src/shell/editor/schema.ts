// The editor's schema, for tests and for anything that converts documents without an editor open.

import { getSchema } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { schemaExtensions } from './extensions.ts';

let schema: Schema | null = null;

export const editorSchema = (): Schema => {
  schema ??= getSchema(schemaExtensions());
  return schema;
};
