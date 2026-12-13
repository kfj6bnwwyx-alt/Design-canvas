const strict = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The bytes as text if they are well-formed UTF-8, else null. A byte-order mark stays in the text, as `readFile` keeps it. */
export function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return strict.decode(bytes);
  } catch {
    return null;
  }
}
