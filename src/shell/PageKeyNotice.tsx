import { usePageKeyNotice } from './pageKey.ts';
import { TroubleNotice } from './TroubleNotice.tsx';

/** That this page can't act for the person now, and what to do about it. */
export function PageKeyNotice() {
  const notice = usePageKeyNotice();
  return notice && <TroubleNotice text={notice.text} dismiss={notice.dismiss} />;
}
