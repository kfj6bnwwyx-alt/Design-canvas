import type { Plugin } from 'vite';

export const BUNDLED: string;
export const RECORDS: string[];
export function writeRecord(name: string, outputs: Record<string, unknown>): Promise<void>;
export function fileOf(id: string): string | null;
export function viteBundled(name: string): { plugin: Plugin; worker: () => Plugin };
