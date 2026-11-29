import { useEffect, useRef } from 'react';

/** เครื่องมือเขียนฉากเป็นลำดับขั้น หยุดได้ทุกจังหวะ (ฉากถูกข้ามหรือถอดออกจากหน้า) */
export interface SceneTools {
  wait(ms: number): Promise<void>;
  /** เล่นอนิเมชันแล้วรอจนจบ (Web Animations API) ไม่ await ก็ได้ถ้าอยากให้เล่นพร้อมขั้นถัดไป */
  move(
    el: Element | null | undefined,
    frames: Keyframe[],
    duration: number,
    options?: KeyframeAnimationOptions,
  ): Promise<void>;
}

export type SceneScript = (tools: SceneTools) => Promise<void>;

export const SCENE_EASE = {
  out: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
  pop: 'cubic-bezier(0.2, 1.5, 0.4, 1)',
};

class SceneStopped extends Error {}

/**
 * เล่นฉากจนจบแล้วเรียก onDone คืนฟังก์ชันหยุด (หยุดแล้วไม่เรียก onDone)
 * ฉากที่ error ก็เรียก onDone เหมือนกัน เพราะฉากเป็นแค่ของตกแต่ง ห้ามทำให้เข้าเกมไม่ได้
 */
export function runScene(script: SceneScript, onDone: () => void): () => void {
  let stopped = false;
  const animations = new Set<Animation>();
  const timers = new Map<ReturnType<typeof setTimeout>, () => void>();

  const check = () => {
    if (stopped) throw new SceneStopped();
  };
  /** ขั้นที่ไม่ได้ await ต้องไม่กลายเป็น unhandled rejection ตอนหยุดฉาก */
  const quiet = (p: Promise<void>) => {
    p.catch(() => undefined);
    return p;
  };

  const tools: SceneTools = {
    wait: (ms) =>
      quiet(
        new Promise<void>((resolve) => {
          const id = setTimeout(() => {
            timers.delete(id);
            resolve();
          }, ms);
          timers.set(id, resolve);
        }).then(check),
      ),
    move: (el, frames, duration, options) =>
      quiet(
        (async () => {
          check();
          if (!el) return;
          const animation = el.animate(frames, {
            duration,
            easing: SCENE_EASE.out,
            fill: 'both',
            ...options,
          });
          animations.add(animation);
          await animation.finished;
          check();
        })(),
      ),
  };

  void (async () => {
    try {
      await script(tools);
    } catch (error) {
      if (!stopped) console.error('[scene]', error);
    }
    if (!stopped) onDone();
  })();

  return () => {
    stopped = true;
    for (const [id, resolve] of timers) {
      clearTimeout(id);
      resolve();
    }
    for (const animation of animations) animation.cancel();
  };
}

/** เล่นฉากครั้งเดียวตอน mount หยุดเองตอน unmount */
export function useScene(script: SceneScript, onDone: () => void) {
  const latest = useRef({ script, onDone });
  useEffect(() => {
    latest.current = { script, onDone };
  });
  useEffect(
    () =>
      runScene(
        (tools) => latest.current.script(tools),
        () => latest.current.onDone(),
      ),
    [],
  );
}
