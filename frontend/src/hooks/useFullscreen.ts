import { useCallback, useEffect, useState, type RefObject } from 'react';

export function useFullscreen(ref?: RefObject<HTMLElement | null>) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const on = () => setActive(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void (ref?.current ?? document.documentElement).requestFullscreen?.();
  }, [ref]);
  return { active, toggle };
}
