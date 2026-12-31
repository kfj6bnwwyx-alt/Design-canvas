import type { Metafile } from 'esbuild';
import type { Plugin } from 'vite';

export const BUNDLED: string;
export const RECORDS: string[];
export function writeRecord(name: string, outputs: Record<string, unknown>): Promise<void>;
export function readRecords(): Promise<Metafile>;
export function shippedPackages(metafile: Metafile, root?: string): { name: string; version: string; folder: string }[];
export function fileOf(id: string): string | null;
export function viteBundled(name: string): { plugin: Plugin; worker: () => Plugin };
