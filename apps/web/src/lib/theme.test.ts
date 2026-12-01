import { describe, expect, it } from 'vitest';
import { overrideFor, resolveTheme, THEME_SCRIPT } from './theme';

const SAVED = [null, 'light', 'dark', 'ค่าเสีย'];

describe('โทนสี', () => {
  it('ใช้ค่าที่เลือกไว้ก่อน ไม่มีหรือค่าเสีย = ตามเครื่อง', () => {
    expect(resolveTheme(null, true)).toBe('dark');
    expect(resolveTheme(null, false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
    expect(resolveTheme('ค่าเสีย', true)).toBe('dark');
  });

  it('เลือกโทนที่ตรงกับเครื่อง = เลิกจำ กลับไปตามเครื่อง', () => {
    expect(overrideFor('dark', true)).toBeNull();
    expect(overrideFor('light', false)).toBeNull();
    expect(overrideFor('light', true)).toBe('light');
    expect(overrideFor('dark', false)).toBe('dark');
  });

  /** รันสคริปต์ใน <head> กับเบราว์เซอร์จำลอง */
  function runScript(getItem: () => string | null, systemDark: boolean) {
    const document = { documentElement: { dataset: {} as Record<string, string> } };
    new Function('localStorage', 'matchMedia', 'document', THEME_SCRIPT)(
      { getItem },
      () => ({ matches: systemDark }),
      document,
    );
    return document.documentElement.dataset.theme;
  }

  it('สคริปต์ใน <head> ให้ผลเหมือน resolveTheme ทุกกรณี', () => {
    for (const saved of SAVED) {
      for (const systemDark of [true, false]) {
        expect(runScript(() => saved, systemDark)).toBe(resolveTheme(saved, systemDark));
      }
    }
  });

  it('อ่าน localStorage ไม่ได้ = ตามเครื่อง ไม่ error', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(runScript(blocked, true)).toBe('dark');
    expect(runScript(blocked, false)).toBe('light');
  });
});
