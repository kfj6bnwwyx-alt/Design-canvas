// Lists whose items are each a task or not (`- [ ] a` then `- b`), and numbered tasks (`1. [ ] a`), which Markdown has
// and Tiptap's list commands don't expect: moving an item in or out asks that a list's items be of the one kind named,
// and a list of plain items passes for a task list as it is. So an item moves whichever kind it and those around it
// are, and choosing a kind of list makes every item of it that kind.

import { commands, Extension } from '@tiptap/core';
import type { NodeType, Node as PmNode, Schema } from '@tiptap/pm/model';
import { liftListItem, sinkListItem } from '@tiptap/pm/schema-list';
import { EditorState, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';

const LISTS = new Set(['bulletList', 'orderedList', 'taskList']);

export const isListNode = (node: PmNode | null | undefined): node is PmNode => !!node && LISTS.has(node.type.name);

/** Both kinds of item, for the commands that move one. */
const itemTypes = ({ nodes }: Schema) => [nodes.listItem, nodes.taskItem] as NodeType[];

const isUniform = (list: PmNode, item: NodeType) => list.content.content.every((child) => child.type === item);

const isMixed = (list: PmNode) => !!list.firstChild && !isUniform(list, list.firstChild.type);

interface Placed {
  node: PmNode;
  pos: number;
}

/** The list the selection's blocks are items of, or in one item of; or the whole document's one list, all selected. */
function listAt({ $from, $to, from, to }: Selection, doc: PmNode): Placed | null {
  const range = $from.blockRange($to);
  if (from === 0 && to === doc.content.size && doc.childCount === 1 && isListNode(doc.firstChild))
    return { node: doc.firstChild, pos: 0 };
  if (!range) return null;
  for (const depth of [range.depth, range.depth - 1]) {
    if (depth > 0 && isListNode($from.node(depth))) return { node: $from.node(depth), pos: $from.before(depth) };
  }
  return null;
}

/** The innermost list item around the caret. */
export function itemAt({ $from }: Selection): Placed | null {
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'listItem' || node.type.name === 'taskItem') return { node, pos: $from.before(depth) };
  }
  return null;
}

/**
 * Make the caret's item a task, or a task a plain item; the others stay as they are. A list of bullets that gets a task
 * becomes one that can hold them, and back once it has none, the same list to Markdown. False outside a list.
 */
export function toggleTaskItem(tr: Transaction): boolean {
  const at = itemAt(tr.selection);
  if (!at) return false;
  const { listItem, taskItem, bulletList, taskList } = tr.doc.type.schema.nodes;
  const $item = tr.doc.resolve(at.pos);
  const [list, listPos] = [$item.parent, $item.before()];
  // Setting a node's kind keeps every position, so the caret stays where it was.
  if (at.node.type === listItem) {
    if (list.type === bulletList) tr.setNodeMarkup(listPos, taskList);
    tr.setNodeMarkup(at.pos, taskItem, { checked: false });
  } else {
    tr.setNodeMarkup(at.pos, listItem);
    const tasks = tr.doc.nodeAt(listPos)?.content.content.some((i) => i.type === taskItem);
    if (list.type === taskList && !tasks) tr.setNodeMarkup(listPos, bulletList);
  }
  return true;
}

/** The list as another kind, every item of it that kind too, and the lists in them where the kind of item changes. */
function remade(list: PmNode, type: NodeType, item: NodeType): PmNode {
  const deep = !isUniform(list, item);
  const items = list.content.content.map((old) => {
    const blocks = old.content.content.map((b) => (deep && isListNode(b) ? remade(b, type, item) : b));
    return item.create(old.type === item ? old.attrs : null, blocks);
  });
  return type.create(type === list.type ? list.attrs : null, items);
}

/** Join the list at `pos` with one of its kind right before or after it. */
function joinBeside(tr: Transaction, pos: number): void {
  const list = tr.doc.nodeAt(pos);
  if (!list) return;
  const end = pos + list.nodeSize;
  if (tr.doc.resolve(end).nodeAfter?.type === list.type) tr.join(end);
  if (tr.doc.resolve(pos).nodeBefore?.type === list.type) tr.join(pos);
}

/** Make the list chosen another kind. False where there's none, or it's that kind already. */
export function changeList(tr: Transaction, type: NodeType, item: NodeType): boolean {
  const list = listAt(tr.selection, tr.doc);
  if (!list || (list.node.type === type && isUniform(list.node, item))) return false;
  // The new list is as long as the old one, so the selection is where it was.
  const selection = tr.selection.toJSON();
  tr.replaceWith(list.pos, list.pos + list.node.nodeSize, remade(list.node, type, item));
  tr.setSelection(Selection.fromJSON(tr.doc, selection));
  joinBeside(tr, list.pos);
  return true;
}

/**
 * Where an item goes out into a list of bullets and is a task, that list becomes one that can hold tasks: the same list
 * to Markdown, which says which of its items are tasks.
 */
function makeRoom(tr: Transaction): void {
  const list = listAt(tr.selection, tr.doc);
  const $list = list && tr.doc.resolve(list.pos);
  if (!$list || $list.depth < 2 || $list.node(-1).type.name !== 'bulletList') return;
  if (list.node.type.name !== 'bulletList') tr.setNodeMarkup($list.before(-1), tr.doc.type.schema.nodes.taskList);
}

/** The end of the last item in a list, down through the lists that end each. */
function lastItemEnd(list: PmNode, pos: number): { item: PmNode; end: number; mixed: boolean } | null {
  const item = list.lastChild;
  if (!item) return null;
  const end = pos + list.nodeSize - 2;
  const inner = isListNode(item.lastChild) ? lastItemEnd(item.lastChild, end - item.lastChild.nodeSize) : null;
  return inner ? { ...inner, mixed: inner.mixed || isMixed(list) } : { item, end, mixed: isMixed(list) };
}

/** Backspace at the start of a paragraph after a list with both kinds of item: into its last item, whichever that is. */
export function joinMixedBefore(tr: Transaction): boolean {
  const { $from, empty } = tr.selection;
  if (!empty || $from.parentOffset !== 0 || $from.parent.type.name !== 'paragraph') return false;
  const at = $from.before();
  const list = tr.doc.resolve(at).nodeBefore;
  const last = isListNode(list) ? lastItemEnd(list, at - list.nodeSize) : null;
  if (!last?.mixed) return false;
  const text = $from.parent;
  const into = last.item.lastChild;
  tr.delete(at, at + text.nodeSize);
  if (into?.type === text.type) {
    tr.insert(last.end - 1, text.content).setSelection(TextSelection.create(tr.doc, last.end - 1));
  } else {
    tr.insert(last.end, text).setSelection(TextSelection.create(tr.doc, last.end + 1));
  }
  return true;
}

/** Backspace after a list of both kinds of item. */
export const MixedListKeys = Extension.create({
  name: 'canvasMixedListKeys',
  // Before the list keys, which would put the text into the last item of one kind.
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Backspace: ({ editor }) => {
        if (!joinMixedBefore(editor.state.tr)) return false;
        return editor.commands.command(({ tr }) => joinMixedBefore(tr));
      },
    };
  },
});

/** Tiptap's own list commands, which its keys and the toolbar call, done right for a list of both kinds of item. */
export const MixedLists = Extension.create({
  name: 'canvasMixedLists',
  addCommands() {
    return {
      toggleList: (list, item, keepMarks, attributes) => (props) => {
        const { nodes } = props.state.schema;
        const typeOf = (t: string | NodeType) => (typeof t === 'string' ? nodes[t] : t) as NodeType;
        const change = props.dispatch
          ? props.tr
          : EditorState.create({ doc: props.tr.doc, selection: props.tr.selection }).tr;
        if (changeList(change, typeOf(list), typeOf(item))) return true;
        return commands.toggleList(list, item, keepMarks, attributes)(props);
      },
      liftListItem: () => (props) => {
        if (props.dispatch) makeRoom(props.tr);
        // `tr` is read first: the state has what was changed on it from then.
        const { schema } = props.state.tr.doc.type;
        return liftListItem(itemTypes(schema))(props.state, props.dispatch);
      },
      sinkListItem: () => (props) => sinkListItem(itemTypes(props.state.schema))(props.state, props.dispatch),
    };
  },
});
