export function noticesOf(packages: { name: string; version: string; folder: string }[], root?: string): string;
export function writeNotices(file: string): Promise<void>;
