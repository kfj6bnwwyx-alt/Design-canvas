/** Enter sends and Shift+Enter is a new line, except that Enter finishing an IME composition only finishes it. */
export const isSendKey = (e: { key: string; shiftKey: boolean; nativeEvent: { isComposing: boolean } }): boolean =>
  e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing;
