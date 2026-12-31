/** Where a canvas on this port is opened. */
import { BASE } from './http.ts';

export const canvasUrl = (port: number) => `http://localhost:${port}${BASE}`;
