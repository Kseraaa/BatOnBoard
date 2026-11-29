import { PixelIcon, SCENE_EASE, useScene } from '@batonboard/ui';
import type { GameIntroProps } from '@batonboard/ui';
import { useRef } from 'react';
import { SPYFALL_ICON } from './icon';
import { spyfallMessages } from './messages';

const CARD_PATTERN =
  'repeating-linear-gradient(45deg, rgb(255 255 255 / 0.08) 0 4px, transparent 4px 8px), #2b3168';
/** ความสูงจอที่ฉากวางได้พอดี จอเตี้ยกว่านี้ย่อทั้งฉาก */
const STAGE_HEIGHT = 660;

/**
 * ตำแหน่งไพ่ของแต่ละคน: ครึ่งหนึ่งเหนือแฟ้ม อีกครึ่งใต้แฟ้ม (แถวละไม่เกิน 4 ใบ)
 * ระยะห่างคิดเป็นจำนวนช่อง ช่องแคบลงตามจอ จึงไม่ล้นแม้เล่น 8 คน
 */
function cardSpots(count: number) {
  const top = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => {
    const above = i < top;
    const inRow = above ? top : count - top;
    const column = (above ? i : i - top) - (inRow - 1) / 2;
    // แถวที่มีแค่ 2 ใบกางออกไปสองข้าง
    return { column: inRow === 2 ? column * 2.2 : column, y: above ? -240 : 205 };
  });
}

/**
 * ฉากเปิด "แฟ้มลับ": แฟ้มเลื่อนขึ้นมา ประทับตรา เปิดอ่าน แล้วแจกไพ่คว่ำตามจำนวนคน
 * โหลดแยกไฟล์ (GameClient.intro) ไม่รู้ view จึงเหมือนกันทุกคนและบอกใบ้ไม่ได้ว่าใครเป็นสายลับ
 */
export default function SecretFileIntro({ locale, playerCount, onDone }: GameIntroProps) {
  const m = spyfallMessages[locale];
  const stage = useRef<HTMLDivElement>(null);
  const folder = useRef<HTMLDivElement>(null);
  const cover = useRef<HTMLDivElement>(null);
  const stamp = useRef<HTMLSpanElement>(null);
  const cards = useRef<HTMLDivElement>(null);
  const spots = cardSpots(playerCount);

  useScene(async ({ wait, move }) => {
    if (stage.current) {
      const scale = Math.min(1, window.innerHeight / STAGE_HEIGHT);
      stage.current.style.transform = `scale(${scale})`;
    }
    await move(
      folder.current,
      [{ transform: 'translateY(100vh) rotate(12deg)' }, { transform: 'none' }],
      520,
    );
    await move(
      stamp.current,
      [
        { opacity: 0, transform: 'scale(3) rotate(-20deg)' },
        { opacity: 1, transform: 'scale(1) rotate(-9deg)' },
      ],
      200,
      { easing: 'ease-in' },
    );
    // แรงกระแทกของตราประทับ
    await move(
      folder.current,
      [
        { transform: 'translate(0, 0)' },
        { transform: 'translate(-5px, 4px)' },
        { transform: 'translate(4px, -3px)' },
        { transform: 'translate(0, 0)' },
      ],
      180,
    );
    await wait(250);
    await move(
      cover.current,
      [{ transform: 'rotateY(0deg)' }, { transform: 'rotateY(-125deg)' }],
      520,
      { easing: 'ease-in-out' },
    );
    await wait(700);
    // คนเยอะแจกเร็วขึ้น ฉากจึงยาวเท่าเดิม
    const gap = 330 / Math.max(1, spots.length - 1);
    await Promise.all(
      spots.map(({ column, y }, i) =>
        move(
          cards.current?.children[i],
          [
            { transform: 'scale(0.3)', opacity: 0 },
            {
              transform: `translate(calc(${column} * min(84px, 22vw)), ${y}px) rotate(${i % 2 ? 7 : -7}deg)`,
              opacity: 1,
            },
          ],
          380,
          { delay: i * gap, easing: SCENE_EASE.out },
        ),
      ),
    );
    await wait(200);
  }, onDone);

  return (
    <div ref={stage} className="absolute inset-0 grid place-items-center">
      {/* ซ่อนไว้ใต้จอก่อน ไม่ให้แวบขึ้นมาก่อนอนิเมชันเริ่ม */}
      <div
        ref={folder}
        className="relative h-75 w-59 perspective-[900px]"
        style={{ transform: 'translateY(100vh)' }}
      >
        <div className="absolute inset-0 rounded-[6px_18px_18px_18px] bg-[#c9974f] before:absolute before:-top-5 before:left-0 before:h-7 before:w-24 before:rounded-t-[10px] before:bg-[#c9974f]" />
        <div className="absolute inset-x-3 inset-y-2.5 grid place-items-center rounded-md bg-[#fdfbf2] p-4 text-center text-2xl font-medium leading-snug whitespace-pre-line text-[#20233a]">
          {m.intro.paper}
        </div>
        <div
          ref={cover}
          className="absolute inset-0 grid origin-left place-content-center justify-items-center gap-6 rounded-[6px_18px_18px_18px] bg-[#e8bd75] text-[#20233a] backface-hidden"
        >
          <PixelIcon rows={SPYFALL_ICON} className="w-21" />
          <span
            ref={stamp}
            className="rounded-lg border-5 border-[#b3261e] px-3 py-0.5 text-center text-2xl font-semibold text-[#b3261e] opacity-0"
          >
            {m.card.back}
          </span>
        </div>
      </div>
      <div ref={cards}>
        {spots.map((_, i) => (
          <div
            key={i}
            className="absolute top-1/2 left-1/2 -mt-12 -ml-8.5 grid h-24 w-17 place-items-center rounded-[10px] border-2 border-[#7d86c4] text-[#dfe4ff] opacity-0"
            style={{ background: CARD_PATTERN }}
          >
            <PixelIcon rows={SPYFALL_ICON} className="w-8" />
          </div>
        ))}
      </div>
    </div>
  );
}
