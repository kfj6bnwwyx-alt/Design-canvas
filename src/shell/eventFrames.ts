/**
 * Reads the event stream's text as it comes, in pieces that end anywhere, and hands on each event once it's whole. Only
 * what the canvas's server writes (server/events.ts): an event's name, one line of data, and comments.
 */
export function eventFrames(hear: (event: string, data: string) => void): (text: string) => void {
  let rest = '';
  return (text) => {
    const frames = (rest + text).split('\n\n');
    rest = frames.pop() ?? '';
    for (const frame of frames) {
      const [name, data] = frame.split('\n');
      if (name.startsWith('event: ') && data?.startsWith('data: ')) hear(name.slice(7), data.slice(6));
    }
  };
}
