export function noticesOf(packages: { name: string; version: string; folder: string }[], root?: string): string;
type Metafile = import('./bundled.mjs').Metafile;
export function viewerShare(metafile: Metafile): Metafile;
export function writeNotices(file: string, share?: (metafile: Metafile) => Metafile): Promise<void>;
