import { useEffect, useState } from 'react';
import { type Loaded, loadPublished, NOT_SHOWN } from './loadBoard.ts';
import { Viewer } from './Viewer.tsx';

/** Loads the board beside the page, and says plainly when it can't be shown. */
export function App() {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  useEffect(() => {
    let current = true;
    loadPublished().then((l) => current && setLoaded(l));
    return () => {
      current = false;
    };
  }, []);

  if (loaded?.status === 'ready') return <Viewer published={loaded.board} />;
  const status = loaded?.status ?? 'loading';
  return (
    <main className="viewer-notice" role={status === 'loading' ? 'status' : 'alert'}>
      <p>{NOT_SHOWN[status]}</p>
    </main>
  );
}
