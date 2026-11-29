import { useEffect, useState } from 'react';

/** スマホくらいの幅（U-19〜U-21 の作りに切り替える） */
const QUERY = '(max-width: 700px)';

export function useCompact(): boolean {
  const [on, setOn] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(QUERY).matches);
  useEffect(() => {
    const m = matchMedia(QUERY);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return on;
}

/** 指で操作する端末か */
export const isCoarsePointer = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
