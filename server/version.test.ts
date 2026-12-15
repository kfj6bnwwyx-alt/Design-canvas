import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { canvasVersion } from './version.ts';

describe('canvasVersion', () => {
  it("is the canvas's own package version, from source", () => {
    const own = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, '..', 'package.json'), 'utf8'));
    expect(canvasVersion()).toBe(own.version);
  });

  it('finds the package from the built bundle, two folders down, and passes over another package on the way', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-version-'));
    fs.mkdirSync(path.join(root, 'dist', 'server'), { recursive: true });
    fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify({ name: 'visual-canvas', version: '9.9.9' }));
    fs.writeFileSync(path.join(root, 'dist', 'package.json'), JSON.stringify({ name: 'other', version: '1.0.0' }));
    expect(canvasVersion(pathToFileURL(path.join(root, 'dist', 'server', 'cli.js')).href)).toBe('9.9.9');
    fs.rmSync(root, { recursive: true });
  });

  it('is null when no canvas package is above it', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'canvas-version-'));
    expect(canvasVersion(pathToFileURL(path.join(root, 'cli.js')).href)).toBeNull();
    fs.rmSync(root, { recursive: true });
  });
});
