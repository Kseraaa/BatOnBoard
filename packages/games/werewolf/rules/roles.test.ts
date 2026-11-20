import { describe, expect, it } from 'vitest';
import { MAX_PLAYERS, MIN_PLAYERS } from './constants';
import { balanceOf, dealtDeck, deckSize, maxWolvesFor, presetDeck, ROLE_IDS, ROLES } from './roles';

describe('ชุดไพ่แนะนำ', () => {
  for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n += 1) {
    it(`${n} คน: ไพ่พอดีคน มีหมาป่า และแต้มสมดุลไม่เกิน ±3`, () => {
      const deck = presetDeck(n);
      expect(deckSize(deck)).toBe(n);
      expect(deck.werewolf ?? 0).toBeGreaterThanOrEqual(1);
      expect(deck.werewolf ?? 0).toBeLessThanOrEqual(maxWolvesFor(n));
      expect(Math.abs(balanceOf(deck))).toBeLessThanOrEqual(3);
      for (const id of ROLE_IDS) expect(deck[id] ?? 0).toBeLessThanOrEqual(ROLES[id].max);
    });
  }
});

describe('dealtDeck', () => {
  it('ไพ่ไม่พอเติมชาวบ้าน', () => {
    expect(dealtDeck({ werewolf: 1, seer: 1 }, 5)).toEqual([
      'werewolf',
      'seer',
      'villager',
      'villager',
      'villager',
    ]);
  });

  it('ไพ่เกินตัดออก แต่เหลือหมาป่าอย่างน้อย 1 ตัว', () => {
    const hand = dealtDeck(
      { werewolf: 1, seer: 1, doctor: 1, witch: 1, hunter: 1, cupid: 1 },
      5,
      () => 0,
    );
    expect(hand).toHaveLength(5);
    expect(hand).toContain('werewolf');
  });

  it('หมาป่าเกินครึ่งเปลี่ยนเป็นชาวบ้าน', () => {
    const hand = dealtDeck({ werewolf: 5 }, 6);
    expect(hand.filter((r) => r === 'werewolf')).toHaveLength(maxWolvesFor(6));
  });
});
