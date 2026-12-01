'use client';

import { useEffect, useRef, useState } from 'react';
import { startFlow } from './flow-gradient';
import { useTheme } from './theme';

function useMedia(query: string): boolean | null {
  // null = ยังไม่รู้ (ก่อน hydrate) จึงยังไม่เริ่มเอฟเฟกต์
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/**
 * พื้นหลังสีไหล (ทั้งมือถือและคอม) วางทับวงสีนิ่งของ ClayShell แล้วค่อย ๆ ปรากฏเมื่อวาดเฟรมแรกเสร็จ
 * เห็นวงสีนิ่งแทนถ้าไม่มี WebGL ที่ใช้ GPU จริง, GPU หลุด หรือตั้งลดการเคลื่อนไหว/ลดความโปร่งไว้
 */
export function FlowBackdrop() {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const theme = useTheme();
  const reduced = useMedia(
    '(prefers-reduced-motion: reduce), (prefers-reduced-transparency: reduce)',
  );

  useEffect(() => {
    if (theme === null || reduced !== false || !host.current) return;
    const stop = startFlow(host.current, {
      dark: theme === 'dark',
      onReady: () => setReady(true),
      onLost: () => setReady(false),
    });
    return () => {
      stop?.();
      setReady(false);
    };
  }, [theme, reduced]);

  return <div ref={host} className="clay-flow" data-ready={ready} />;
}
