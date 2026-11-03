export type Reply = { content: { type: 'text'; text: string }[]; isError?: boolean };

export const text = (data: unknown): Reply => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
export const error = (message: string): Reply => ({ content: [{ type: 'text', text: message }], isError: true });
