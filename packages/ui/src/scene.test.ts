import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runScene } from './scene';

describe('runScene', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('เล่นตามลำดับจนจบแล้วเรียก onDone ครั้งเดียว', async () => {
    const steps: string[] = [];
    const onDone = vi.fn();
    runScene(async ({ wait }) => {
      steps.push('a');
      await wait(100);
      steps.push('b');
    }, onDone);
    await vi.advanceTimersByTimeAsync(99);
    expect(steps).toEqual(['a']);
    expect(onDone).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(steps).toEqual(['a', 'b']);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('หยุดกลางฉาก: ขั้นถัดไปไม่ทำงาน ไม่เรียก onDone และไม่เหลือ timer', async () => {
    const after = vi.fn();
    const onDone = vi.fn();
    const stop = runScene(async ({ wait }) => {
      await wait(100);
      after();
    }, onDone);
    stop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(after).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ฉากที่ error ยังเรียก onDone (ต้องเข้าเกมได้เสมอ)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onDone = vi.fn();
    runScene(() => Promise.reject(new Error('broken')), onDone);
    await vi.advanceTimersByTimeAsync(0);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it('move รออนิเมชันจบ ข้าม element ที่ไม่มี และยกเลิกอนิเมชันตอนหยุด', async () => {
    let finish: () => void = () => undefined;
    const cancel = vi.fn();
    const animate = vi.fn(() => ({
      finished: new Promise<void>((resolve) => (finish = resolve)),
      cancel,
    }));
    const el = { animate } as unknown as Element;
    const after = vi.fn();
    const stop = runScene(
      async ({ move }) => {
        await move(null, [], 100);
        await move(el, [{ opacity: 0 }], 200);
        after();
        await move(el, [{ opacity: 1 }], 200);
      },
      () => undefined,
    );
    await vi.advanceTimersByTimeAsync(0);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(after).not.toHaveBeenCalled();
    finish();
    await vi.advanceTimersByTimeAsync(0);
    expect(after).toHaveBeenCalledTimes(1);
    expect(animate).toHaveBeenCalledTimes(2);
    stop();
    expect(cancel).toHaveBeenCalled();
  });
});
