# CLAUDE.md — BatOnBoard

**BatOnBoard** คือแพลตฟอร์มเล่นบอร์ดเกมออนไลน์ที่รวมหลายเกมไว้ในที่เดียว เกมแรกคือเกมสายลับแบบ Spyfall
เป้าหมายของเฟสแรก: เพื่อน 3–8 คนเปิดลิงก์ห้องเดียวกันแล้วเล่นจบรอบได้จริงบนมือถือ

> ชื่อ "Spyfall" ใช้เป็นชื่อเรียกภายในโค้ดเท่านั้น ห้ามใส่ชื่อนี้หรือรายการสถานที่จากเกมต้นฉบับลงใน UI หรือข้อมูลเกม
> ใช้ชื่อเกมที่แสดงต่อผู้ใช้เป็นตัวแปรเดียว (`GAME_DISPLAY_NAME`) และเขียนชุดสถานที่ขึ้นใหม่เองทั้งหมด

---

## กฎสถาปัตยกรรม (ห้ามละเมิด)

1. **Server เป็นผู้ตัดสินทุกอย่าง** — client ส่งแค่ action ห้ามคำนวณผลเกมฝั่ง client
2. **ข้อมูลลับไม่ออกจาก server** — ห้ามส่ง game state เต็มไป client ทุกครั้งที่ส่งข้อมูลเกมต้องผ่าน `playerView(state, viewerId)` และส่งแยกรายผู้เล่น ห้าม broadcast state เดียวให้ทั้งห้อง
3. **กติกาเป็นโค้ดบริสุทธิ์** — โค้ดใน `packages/games/*/rules` ห้าม import network, DB หรือ React ห้ามเรียก `Math.random()` หรือ `Date.now()` ให้ใช้ `rng` และ `now` ที่ถูกส่งเข้ามา
4. **Platform ไม่รู้จักกติกาเกม** — `packages/engine`, `packages/rooms` และ API ของ `apps/web` ห้ามมีโค้ดเฉพาะเกมใดเกมหนึ่ง การเพิ่มเกมใหม่ต้องทำได้ด้วยการเพิ่มโฟลเดอร์ใน `packages/games/` และลงทะเบียนใน registry เท่านั้น
5. **ห้ามเชื่อ input จาก client** — ทุก payload ต้องผ่าน Zod schema ก่อนเข้า `validate`

---

## Tech stack

| ส่วน | ใช้ |
| --- | --- |
| ภาษา | TypeScript (strict) ทั้งระบบ |
| Monorepo | pnpm workspaces |
| Frontend | Next.js (App Router) + React + Tailwind CSS + shadcn/ui |
| Game server | Next.js Route Handlers ใน `apps/web` (serverless บน Vercel) + polling ~1 วินาที ไม่มี WebSocket |
| ตรวจ input | Zod |
| State ห้อง | Upstash Redis (production) · หน่วยความจำของ `next dev` (dev/e2e) |
| Database | ยังไม่ใช้ใน MVP — เฟส 2: PostgreSQL + Drizzle ORM |
| ผู้เล่น | guest: ชื่อเล่น + `playerToken` แบบสุ่ม ไม่มีระบบสมัครใน MVP |
| Testing | Vitest (unit) + Playwright (e2e หลายผู้เล่น) |
| Deploy | Vercel อย่างเดียว (เว็บ + API) + Upstash Redis จาก Vercel Marketplace |

---

## โครงสร้างโปรเจกต์

```
batonboard/
├─ apps/
│  └─ web/              # Next.js: หน้าเว็บ + API ห้อง (src/app/api, src/server)
├─ packages/
│  ├─ engine/           # GameDefinition, type กลาง, game runner, registry
│  ├─ rooms/            # logic ห้องแบบบริสุทธิ์ + RoomService + RoomStore
│  ├─ protocol/         # HTTP API + Zod schema ที่ฝั่ง client และ server ใช้ร่วม
│  ├─ ui/               # component ใช้ร่วม (ปุ่ม, การ์ด, นาฬิกา)
│  └─ games/
│     ├─ spyfall/
│     │  ├─ rules/      # กติกาบริสุทธิ์ + unit test
│     │  ├─ client/     # หน้าจอเกม (React)
│     │  └─ data/       # ชุดสถานที่และบทบาท (เขียนเอง)
│     ├─ boss/          # เกมที่ 2 "I'm Big Deal" (กำลังทำ ดู docs/boss-plan.md)
│     ├─ poets/         # เกมที่ 3 "หมู่บ้านแห่งกวี" (spyfall แบบโวหาร)
│     └─ werewolf/      # เกมที่ 4 "มนุษย์หมาป่า" (จัดไพ่บทบาทเอง + แต้มสมดุล)
└─ e2e/                 # Playwright: เทสต์ผู้เล่นหลายคน
```

---

## Game interface (`packages/engine`)

```ts
export type PlayerId = string;

export interface Rng {
  next(): number;                 // [0, 1)
  int(maxExclusive: number): number;
  shuffle<T>(items: readonly T[]): T[]; // คืน array ใหม่
}

export interface ActionContext {
  hostId: PlayerId;               // host ปัจจุบันของห้อง (ห้องเป็นคนส่งให้)
}

export interface GameDefinition<State, Action, View, Options = unknown> {
  id: string;                     // 'spyfall'
  minPlayers: number;
  maxPlayers: number;
  actionSchema: ZodType<Action>;  // ใช้ตรวจ payload จาก client
  optionsSchema: ZodType<Options>; // ตั้งค่าห้องก็มาจาก client ต้องตรวจเหมือนกัน
  defaultOptions: Options;
  setup(players: PlayerId[], options: Options, rng: Rng, now: number): State;
  validate(state: State, action: Action, by: PlayerId, ctx: ActionContext): string | null; // รหัส error เช่น 'not-host' หรือ null
  apply(state: State, action: Action, by: PlayerId, now: number, rng: Rng): State;
  playerView(state: State, viewer: PlayerId): View;  // ตัดข้อมูลลับออก
  nextDeadline?(state: State): number | null;        // เวลาที่ server ต้องปลุกเกม
  onDeadline?(state: State, now: number): State;     // เช่น หมดเวลาถาม
  onPlayerLeave?(state: State, player: PlayerId, now: number): State; // ถูกเตะ/ออกกลางเกม
  isOver(state: State): boolean;                     // true = ไม่รับ action ใด ๆ อีก (ห้องกลับล็อบบี้)
}
```

> `setup` รับ `now` เพราะต้องตั้ง `deadline` ของรอบแรก และ `apply` รับ `rng` เพราะ `NEXT_ROUND` ต้องสุ่มใหม่ (ดู "การตัดสินใจเชิงออกแบบ")

### Action pipeline (server)

```
POST /api/rooms/<code>/action → โหลดห้อง → tick (deadline ที่เลยมาแล้ว)
→ actionSchema.parse → validate → apply → เขียนกลับ (compare-and-set)
→ ตอบ snapshot = playerView(state, ผู้ส่ง) · คนอื่นได้ view ของตัวเองตอน poll
```

engine มี pipeline นี้เป็นฟังก์ชันบริสุทธิ์ใน `runner.ts` server ใช้ฟังก์ชันเหล่านี้ ไม่เรียก method ของเกมเอง:

| ฟังก์ชัน | หน้าที่ |
| --- | --- |
| `startGame(game, players, rawOptions, rng, now)` | ตรวจจำนวนผู้เล่น ชื่อซ้ำ และ `optionsSchema` แล้วเรียก `setup` |
| `dispatchAction(game, state, payload, by, ctx, now, rng)` | ตรวจว่าเกมยังไม่จบ → `safeParse` → `validate` → `apply` คืน `Result<State>` |
| `getDeadline(game, state)` | deadline ถัดไป (เป็น `null` เมื่อเกมจบ) |
| `fireDeadline(game, state, now)` | เรียก `onDeadline` เฉพาะเมื่อถึงเวลาจริง ถ้ายังไม่ถึงคืน object เดิม |
| `removePlayer(game, state, player, now)` | เรียก `onPlayerLeave` |
| `viewsFor(game, state, viewers)` | `Map<PlayerId, View>` แยกรายคน |

- รหัส error ของ engine อยู่ใน `EngineError`: `invalid-action`, `invalid-options`, `too-few-players`, `too-many-players`, `duplicate-players`, `game-over` ส่วนรหัสของแต่ละเกมกำหนดใน `validate` และ client เป็นคนแปลรหัสเป็นข้อความ
- `createRng(seed)` ใช้อัลกอริทึม mulberry32 ห้องสุ่ม seed ลับจาก `crypto` ตอนสร้าง แล้วแต่ละคำสั่งใช้ rng ที่ได้จาก seed กับ `version` ของห้อง จึงไม่ต้องเก็บสถานะ rng
- `createRegistry()` เป็น factory ไม่ใช่ singleton ห้าม id ซ้ำ และตรวจช่วงจำนวนผู้เล่น

---

## Spyfall (`packages/games/spyfall`)

แพลตฟอร์มทำหน้าที่แจกการ์ด จับเวลา และนับโหวต ผู้เล่นถามตอบกันเองนอกระบบ (ต่อหน้า หรือผ่าน Discord/LINE call) **ไม่ต้องทำแชตหรือระบบเสียงใน MVP**

### กติกา

- ผู้เล่น 3–8 คน สุ่มสายลับ 1 คน คนอื่นได้สถานที่เดียวกันและบทบาทคนละอย่าง
- สุ่มผู้เริ่มถามคนแรก แสดงให้ทุกคนเห็น
- ช่วงถามตอบมีเวลาจำกัด (ค่าเริ่มต้น 8 นาที ปรับได้ในตั้งค่าห้อง)
- **สายลับห้ามเปิดตัวก่อน** ช่วงถามตอบไม่มีการกล่าวหาหรือเดา ทุกคนถามตอบกันจนหมดเวลา หรือ host กด "เริ่มโหวตเลย"
- **ต่างคนต่างโหวต** (กติกาใหม่ 2026-10-21): ทุกคนรวมสายลับโหวต 1 คนแบบลับ (เลือกตัวเองไม่ได้ เปลี่ยนใจไม่ได้) ปิดรอบเมื่อโหวตครบหรือหมดเวลา (ไม่โหวต = งดออกเสียง) คะแนนมากที่สุดคนเดียว = ถูกเลือก ถ้าคะแนนสูงสุดเสมอ → โหวตใหม่หนึ่งครั้งเฉพาะคนที่เสมอ ถ้ายังเสมอหรือไม่มีใครโหวตเลย = ไม่มีใครถูกเลือก (นับเป็นโหวตผิด)
- จากนั้น**สายลับต้องทายสถานที่ทุกครั้ง** (ไม่ทันเวลา = ทายผิด) คะแนน (2026-10-21):
  - โหวตถูก (เลือกสายลับ) + ทายถูก → สายลับ +1 · ทายผิด → **เฉพาะคนที่โหวตสายลับ**ในรอบที่ตัดสิน คนละ +1
  - โหวตผิด + ทายถูก → สายลับ +2 · ทายผิด → สายลับ +1 (รอดจากการโหวตก็ได้แต้มแล้ว)
- ผู้ชนะแต่ละรอบ (`result.winners`) ได้คนละ `result.points` แต้ม host ตั้งจำนวนรอบต่อแมตช์ได้ (ดู "แมตช์หลายรอบ")

### State และ Action

```ts
type Phase = 'questioning' | 'voting' | 'guessing' | 'reveal'; // ล็อบบี้เป็นของห้อง ไม่ใช่ของเกม

interface SpyfallState {
  phase: Phase;
  players: PlayerId[];
  spy: PlayerId;
  locationId: string;
  roles: Record<PlayerId, string>;      // บทบาทของคนที่ไม่ใช่สายลับ
  deck: LocationDef[];                  // สถานที่ที่ใช้ได้ในเกมนี้ (ไม่ส่งใน view)
  firstAsker: PlayerId;
  durationMs: number;                   // เวลาถามตอบจากตั้งค่าห้อง (ใช้ซ้ำตอน NEXT_ROUND)
  deadline: number | null;              // เวลาหมดของ phase ปัจจุบัน (ถามตอบ / โหวต / ทาย)
  voting: { candidates: PlayerId[]; ballots: Record<PlayerId, PlayerId> } | null; // รอบที่เปิดอยู่ บัตรเป็นความลับ
  voteRounds: VoteRound[];              // รอบที่ปิดแล้ว (สูงสุด 2) เปิดเผยได้ว่าใครโหวตใคร
  accused: PlayerId | null;             // คนที่เสียงส่วนใหญ่เลือก null = เสมอ/ไม่มีใครโหวต
  spyGuess: string | null;              // สถานที่ที่สายลับทาย (null = ไม่ทันเวลา)
  result: { winner: 'spy' | 'voters' | null; winners: PlayerId[]; reason: WinReason; points?: number } | null;
  scores: Record<PlayerId, number>;     // คะแนนรวมของแมตช์ +result.points ให้ทุกคนใน result.winners
  round?: number;                       // รอบที่เท่าไหร่ของแมตช์ (ห้องเก่าไม่มี = 1)
  rounds?: number | null;               // จำนวนรอบของแมตช์ null = ไม่จำกัด
}

type SpyfallAction =
  | { type: 'START_VOTE' }                        // host เท่านั้น (questioning)
  | { type: 'VOTE'; target: PlayerId }            // voting: คนละครั้งต่อรอบ ห้ามเลือกตัวเอง
  | { type: 'SPY_GUESS'; locationId: string }     // สายลับเท่านั้น และเฉพาะ phase guessing
  | { type: 'NEXT_ROUND' };                       // host เท่านั้น (phase reveal)
// เริ่มรอบแรก = room:start → setup() ไม่มี START_ROUND
// หมดเวลา = onDeadline() ที่ server เรียกเอง (ตอนมี request หลัง deadline) ไม่ใช่ action จาก client
```

### playerView — ใครเห็นอะไร

| ข้อมูล | ผู้เล่นทั่วไป | สายลับ |
| --- | --- | --- |
| สถานที่ | เห็น | **ไม่เห็น** (เห็นรายชื่อสถานที่ทั้งหมดแทน) |
| บทบาทตัวเอง | เห็น | เห็นว่าตัวเองเป็นสายลับ |
| ใครคือสายลับ | เฉพาะ phase `reveal` | รู้อยู่แล้ว |
| บทบาทคนอื่น | เฉพาะ phase `reveal` | เฉพาะ phase `reveal` |
| เวลา, สถานะโหวต, ผล | เห็น | เห็น |

ทั้งผู้เล่นทั่วไปและสายลับเห็นรายชื่อสถานที่ทั้งหมดเป็นตัวช่วยจำ (เหมือนการ์ดอ้างอิงในเกมจริง)

---

## Real-time และห้อง (`packages/rooms` + `apps/web/src/app/api`)

- **ห้อง:** รหัส 6 ตัวอักษร (ตัด 0/O/1/I ที่สับสนง่าย) เข้าร่วมผ่าน `/r/<code>` คนสร้างห้องเป็น host: เริ่มเกม เปลี่ยนตั้งค่า เตะผู้เล่น ถ้า host ออก ให้โอนสิทธิ์ให้คนถัดไป
- **ตัวตน:** ตอนสร้างหรือเข้าห้อง server ออก `playerToken` แบบสุ่ม client เก็บไว้และส่ง `Authorization: Bearer <token>` ทุก request เมื่อรีเฟรชหรือเน็ตหลุด ส่ง token เดิมใน `join` → ผูกกับผู้เล่นเดิม
- **ไม่มี WebSocket:** client poll `GET /api/rooms/<code>?etag=…` ทุก ~1 วินาที (5 วินาทีเมื่อแท็บถูกซ่อน) server ตอบ `null` ถ้า etag ไม่เปลี่ยน คำสั่งทุกตัวตอบ snapshot ล่าสุดทันที
- **ออนไลน์/ออฟไลน์:** ดูจากเวลาล่าสุดที่ผู้เล่น poll (`lastSeen`) ไม่ได้ยินเกิน 15 วินาที = ออฟไลน์ ไม่ลบผู้เล่นทันที host เลือกเตะได้
- **Timer แบบ lazy:** ไม่มี timer บน server ทุก request เรียก `tick()` ซึ่งเรียก `onDeadline` ณ เวลา deadline จริงของทุก deadline ที่เลยมาแล้ว ส่ง `serverNow` ไปกับทุก snapshot ให้ client นับถอยหลังโดยชดเชยนาฬิกาเครื่อง
- **API** (path และ type อยู่ใน `api` ของ `@batonboard/protocol` ทุกคำตอบเป็น `Ack<T>` = `{ ok: true, value } | { ok: false, error: <รหัส> }`):
  - `POST /api/rooms` สร้างห้อง · `POST /api/rooms/<code>/join` เข้าหรือกลับเข้าห้อง → `JoinedMessage { code, playerId, token }`
  - `GET /api/rooms/<code>` poll → `RoomSnapshot { etag, room, view, serverNow } | null`
  - `POST /api/rooms/<code>/{leave,settings,start,lobby,kick,action}` → `RoomSnapshot`

---

## Testing (ต้องมีก่อนถือว่างานเสร็จ)

### Unit test (Vitest) — `packages/games/spyfall/rules`

เขียนเทสต์ข้อแรกก่อนข้ออื่น:

- [x] `JSON.stringify(playerView(state, spy))` ต้องไม่มี id หรือชื่อของสถานที่ปัจจุบัน และไม่มีบทบาทของคนอื่น — `rules/leak.test.ts` และ `index.test.ts` ที่ใช้ data จริงตรวจชื่อสถานที่และชื่อบทบาททั้งไทยและอังกฤษ
- [x] แจกการ์ดแล้วมีสายลับ 1 คนพอดี คนที่เหลือได้สถานที่เดียวกัน
- [x] โหวตได้คนละครั้ง ห้ามโหวตตัวเอง เสียงส่วนใหญ่ถูกเลือก เสมอแล้วโหวตใหม่เฉพาะคนที่เสมอ (กติกาใหม่ 2026-10-21 แทนการกล่าวหา + เอกฉันท์)
- [x] สายลับทายได้เฉพาะหลังโหวต และผลทั้ง 4 แบบ (โหวตถูก/ผิด × ทายถูก/ผิด) ให้ผู้ชนะถูกคน
- [x] ระหว่างโหวตไม่เห็นว่าคนอื่นโหวตใคร และช่วงสายลับทายไม่บอกว่าคนที่ถูกเลือกเป็นสายลับหรือไม่
- [x] action ผิดคนหรือผิด phase ถูกปฏิเสธ (`validate` คืนข้อความ error)
- [x] ใช้ seeded `rng` แล้วผลลัพธ์ซ้ำได้

### E2E (Playwright) — `e2e/`

- [x] เปิด 4 browser context: สร้างห้อง → เข้าร่วมผ่านลิงก์ → เริ่มเกม → มีหน้าจอเดียวที่แสดงว่าเป็นสายลับ
- [x] เริ่มโหวต → ทุกคนโหวต → สายลับทาย → หน้า reveal ถูกต้อง (และกรณีคะแนนเสมอ)
- [x] รีเฟรชกลางเกมแล้วกลับเข้ามาเห็น view เดิม

---

## Conventions

- ชื่อแพลตฟอร์มที่แสดงต่อผู้ใช้คือ "BatOnBoard" (ตัวพิมพ์ตามนี้ทุกที่) ใช้ `batonboard` สำหรับชื่อ repo, โดเมน และ identifier ส่วน package ใช้ scope `@batonboard/*` เช่น `@batonboard/engine`, `@batonboard/spyfall`
- TypeScript `strict: true` ห้ามใช้ `any` ในโค้ดกติกาและ type ที่ส่งผ่าน network
- State เป็น immutable: `apply` คืน object ใหม่เสมอ
- ข้อความ UI ทั้งหมดอยู่ในไฟล์ข้อความแยก (เตรียมรองรับไทย/อังกฤษ) ภาษาเริ่มต้นคือภาษาไทย
- ออกแบบ mobile-first: ผู้เล่นส่วนใหญ่ใช้มือถือ ปุ่มสำคัญต้องกดง่ายด้วยนิ้วเดียว
- หน้าบทบาทต้องซ่อนได้ (กดค้างเพื่อดู หรือปุ่มซ่อน) เพราะคนข้าง ๆ อาจมองเห็นจอ
- API อยู่โดเมนเดียวกับเว็บ (same-origin) จึงไม่ต้องตั้ง CORS
- รัน `pnpm test`, `pnpm typecheck` และ `pnpm lint` ให้ผ่านก่อนจบทุกงาน ถ้าแก้ UI หรือ flow ของห้องให้รัน `pnpm e2e` ด้วย
- CI (GitHub Actions, `.github/workflows/ci.yml`) รันเมื่อ push ไป `main` และทุก pull request มี 2 job: `check` (typecheck, lint, format:check, test และ `next build` ของเว็บ) กับ `e2e` (Playwright บน Chromium) ถ้าเพิ่มคำสั่งตรวจใหม่ ให้เพิ่มใน workflow ด้วย

---

## การตัดสินใจเชิงออกแบบ

บันทึก 2026-10-16 — แก้ส่วนที่กำกวมในสเปกก่อนเริ่มเขียนโค้ด

1. **สิทธิ์ host:** ห้องเป็นเจ้าของข้อมูล host แล้วส่ง `ctx: { hostId }` เข้า `validate` เกมใช้ข้อมูลนี้ตรวจ action ที่ host เท่านั้นทำได้ (เช่น `NEXT_ROUND`) แพลตฟอร์มไม่ต้องรู้ว่า action ไหนเป็นของ host
2. **ไม่มี phase `lobby` ในเกม:** ล็อบบี้เป็นสถานะของห้อง `room:start` เรียก `setup()` แล้วเข้า `questioning` ทันที ตัด `START_ROUND` ออก `NEXT_ROUND` (ทำได้ใน `reveal`) สุ่มสายลับ สถานที่ และบทบาทใหม่ด้วย `rng` ที่ส่งเข้า `apply`
3. **รายชื่อสถานที่อ้างอิงไม่อยู่ใน view:** client import รายชื่อจาก `spyfall/data` แบบ static ส่วน `playerView` ส่งแค่ `locationSetId` เพื่อให้เทสต์ "view ของสายลับไม่มี id สถานที่ปัจจุบัน" เป็นจริงได้ สถานที่ที่ host สร้างเองหรือปิดไว้ก็ส่งผ่าน `room.options` ใน snapshot ซึ่งเป็นข้อมูลสาธารณะ ไม่ส่งใน view (ดูหัวข้อ "เลือกและสร้างสถานที่เอง")
4. ~~**กลไก `final-vote`:**~~ (เลิกใช้แล้ว ดูข้อ 9) ผู้เล่นทุกคนได้สิทธิ์ใหม่ 1 ครั้งในช่วงนี้ (ไม่สน `usedAccusation`) จะ `ACCUSE` หรือ `PASS` ก็ได้ เมื่อมีคนเสนอชื่อ จะเข้าโหวตเอกฉันท์เหมือนช่วงปกติ ถ้าผ่านก็ไป `reveal` ถ้าไม่ผ่านก็กลับ `final-vote` เมื่อทุกคนใช้สิทธิ์ครบ (`finalTurns` ครบ) แล้วยังไม่มีใครถูกจับ สายลับชนะ สายลับเดาสถานที่ใน `final-vote` ไม่ได้
5. ~~**ใครต้องโหวต:**~~ (เลิกใช้แล้ว ดูข้อ 9) ผู้กล่าวหาถือว่าเห็นด้วยอัตโนมัติ ผู้ถูกกล่าวหาโหวตไม่ได้ ผู้เล่นที่เหลือต้องโหวต ถ้าโหวตไม่ผ่าน ผู้กล่าวหาเสียสิทธิ์ของรอบนั้น ถ้ามีคนกด "ไม่เห็นด้วย" ให้ตัดสินว่าไม่ผ่านทันทีโดยไม่ต้องรอคนที่เหลือ
6. **ผู้เล่นหลุดหรือถูกเตะกลางเกม:**
   - โหวตแต่ละรอบมีเวลา 60 วินาที (`VOTE_MS`) สายลับมีเวลาทาย 60 วินาที (`GUESS_MS`) ไม่โหวต = งดออกเสียง ไม่ทาย = ทายผิด
   - ถ้าผู้เล่นถูกเตะหรือออก server เรียก `onPlayerLeave` ถ้าคนที่ออกเป็นสายลับ ทุกคนที่เหลือชนะ (`spy-left`) ถ้าผู้เล่นเหลือน้อยกว่า `minPlayers` จบรอบโดยไม่มีผู้ชนะ (`not-enough-players`) ระหว่างโหวตบัตรของคนที่ออกและเสียงที่ให้คนที่ออกไม่นับ แล้วปิดรอบถ้าที่เหลือโหวตครบ
7. **ชื่อผู้เล่น:** state ของเกมเก็บแค่ `PlayerId` ส่วนชื่อมาจาก `room` ใน snapshot แล้ว client เอามารวมกันเอง
8. **Vercel อย่างเดียว (2026-10-16):** เลิกใช้ `apps/server` (Fastify + Socket.IO บน Fly.io) เพื่อให้ deploy ฟรีบน Vercel ที่เดียว ห้องเก็บใน Upstash Redis และส่ง view ด้วย polling แทน WebSocket (ช้าสุด ~1 วินาที พอสำหรับเกมที่คุยกันนอกระบบ) กฎสถาปัตยกรรมทั้ง 5 ข้อยังเหมือนเดิม โค้ดเดิมดูได้ใน git ที่ commit `9bd009a`
9. **โหวตแบบต่างคนต่างโหวต (2026-10-21):** แทนการกล่าวหา + เอกฉันท์ + `final-vote` ตามที่ผู้ใช้ขอ: สายลับห้ามเปิดตัวก่อน (`SPY_GUESS` ได้เฉพาะ phase `guessing`), โหวตเริ่มเมื่อหมดเวลาหรือ host กด `START_VOTE`, เสียงส่วนใหญ่ (plurality) ถูกเลือก เสมอ = โหวตใหม่ครั้งเดียวเฉพาะคนที่เสมอ เสมออีก = โหวตผิด, สายลับโหวตด้วยและนับคะแนน, สายลับต้องทายทุกครั้ง ผู้ชนะเป็นรายคน (`result.winners`) ไม่ใช่ฝ่าย ห้องที่เล่นค้างจากกติกาเก่าตอน deploy: `onDeadline` ของ phase ที่ไม่รู้จักแค่ล้าง deadline และ view ใช้ค่าเริ่มต้น host กดกลับล็อบบี้ได้

### Monorepo

- package ทั้งหมด export ซอร์ส TypeScript ตรง ๆ (`"exports": "./src/index.ts"`) ไม่ต้อง build ตอนพัฒนา web ใช้ `transpilePackages`
- `pnpm typecheck` = `tsc --noEmit` ในทุก package ผ่าน `pnpm -r`
- `pnpm test` = Vitest ที่ root โดยแต่ละ package เป็น project ของตัวเอง (`vitest.config.ts`)
- `pnpm lint` บังคับกฎสถาปัตยกรรมข้อ 3–4 ด้วย ESLint: โฟลเดอร์ `rules/` ห้าม import socket/fastify/React/DB/Node และห้ามใช้ `Math.random`, `Date.now`, `new Date()` ส่วน `engine` และ `rooms` (ยกเว้นไฟล์เทสต์) ห้าม import เกมใด ๆ
- **ห้ามใช้ `pnpm -s typecheck`** เพราะ `-s` ร่วมกับ `-r --parallel` ซ่อน error ของ tsc ให้ดู exit code หรือรันแบบไม่มี `-s` แทน
- เวอร์ชัน: Node 24, pnpm 10, TypeScript **6.0** (ยังไม่ใช้ 7 เพราะ typescript-eslint รองรับแค่ `<6.1`) ใน TS 6 ค่าเริ่มต้นของ `types` คือ `[]` ดังนั้น package ไหนต้องใช้ Node API ให้ใส่ `"types": ["node"]` เอง

### Spyfall rules

- `rules/` ไม่ import `data/` แต่เป็น factory `createSpyfall({ locationSetId, locations })` เทสต์จึงใช้ชุดสถานที่จำลอง (`rules/fixtures.ts`) ได้ ส่วนเกมที่ลงทะเบียนจริงจะสร้างจาก data ในข้อ 4 factory ตรวจว่ามีอย่างน้อย 2 สถานที่ id ไม่ซ้ำ และแต่ละสถานที่มีบทบาทไม่ซ้ำอย่างน้อย 7 อย่าง (= `MAX_PLAYERS - 1`)
- ค่าคงที่: ถามตอบ 8 นาที (ปรับได้ 1–30 นาที), โหวตรอบละ 60 วินาที (`VOTE_MS`), สายลับทาย 60 วินาที (`GUESS_MS`)
- `NEXT_ROUND` สุ่มสถานที่ใหม่ที่ไม่ซ้ำกับรอบก่อน (จาก `state.deck` เดิม) และเก็บคะแนนไว้
- **เลือกและสร้างสถานที่เอง (2026-10-19):** `SpyfallOptions` มี `disabled` (id ในชุดมาตรฐานที่ปิด) และ `custom` (`{ id: 'custom-<เลข>', name, roles }` ชื่อเป็นภาษาเดียวตามที่พิมพ์) ทั้งสองเป็น optional เพื่อให้ห้องเก่ายังใช้ได้
  - `optionsSchema` สร้างจากชุดมาตรฐานใน factory: ตัดช่องว่างหัวท้าย, ชื่อ/บทบาทยาวไม่เกิน 30 (`MAX_CUSTOM_TEXT`), สร้างเองได้ไม่เกิน 20 แห่ง, แห่งละ 1–15 บทบาทไม่ซ้ำ (`MAX_CUSTOM_ROLES`), ชื่อไม่ซ้ำ (ไม่สนตัวพิมพ์) และต้องเหลือสถานที่อย่างน้อย 2 แห่ง (`MIN_DECK_SIZE`) ไม่งั้นสายลับรู้คำตอบทันที
  - `setup` สร้าง `state.deck` ด้วย `buildDeck` (`rules/deck.ts` ไม่ import zod) ซึ่งเก็บแค่ id และไม่ส่งใน view id บทบาทของที่สร้างเองคือ `<locationId>/r<ลำดับ>` (`customRoleId`) ถ้าบทบาทน้อยกว่าจำนวนคนจะวนซ้ำ (ชุดมาตรฐานมีพอเสมอ ผล seeded rng จึงเหมือนเดิม) `SPY_GUESS` รับเฉพาะ id ใน `deck`
  - ตั้งค่าเปลี่ยนได้เฉพาะในล็อบบี้ `room.options` ระหว่างเล่นจึงตรงกับ `deck` เสมอ client ได้ options ผ่าน `GameScreenProps.options` แล้วหาชื่อด้วย `deckFor` (`client/deck.ts`)
  - หน้าตั้งค่า (`client/settings.tsx`) เก็บสำเนา options ในเครื่อง กดหลายครั้งติดกันจะได้ไม่ส่งค่าเก่าทับ และกันไม่ให้เหลือน้อยกว่า 2 แห่งก่อนส่ง (server ตรวจอีกชั้น) body ทั้งหมดยังต่ำกว่าเพดาน 16 KB
  - **จำชุดล่าสุด:** `client/saved-deck.ts` เก็บ `{ disabled, custom }` ของ host ใน localStorage (`batonboard:spyfall:deck`) เฉพาะเมื่อชุดมีสถานที่สร้างเอง (ปิด/เปิดชุดมาตรฐานอย่างเดียวจะไม่ทับชุดที่ตั้งใจทำ) ห้องใหม่ที่ยังไม่มีสถานที่สร้างเองจะมีปุ่ม "ใช้ชุดสถานที่ล่าสุดของคุณ" จำได้เฉพาะเบราว์เซอร์นั้น จนกว่าจะมีบัญชีในเฟส 3
  - **แชร์/นำเข้า:** `client/share.ts` แปลงชุดเป็นข้อความที่คนอ่านออก (บรรทัด `ไม่ใช้: ชื่อ, ชื่อ` + `# สถานที่` + `- บทบาท`) ส่งใน LINE แล้ววางกลับได้ หรือพิมพ์เองก็ได้ เลือกข้อความแทนไฟล์หรือ base64 เพราะคัดลอก/วางในแชตบนมือถือได้ง่ายสุดและเห็นเนื้อหาก่อนนำเข้า สถานที่มาตรฐานอ้างด้วยชื่อ (ไทยหรืออังกฤษ) จึงไม่ผูกกับ id ตอนนำเข้า id ของที่สร้างเองเรียงใหม่ ทุกคนกดคัดลอกหรือแชร์ได้ (`navigator.share` ถ้ามี) แต่นำเข้าได้เฉพาะ host ปุ่มคัดลอกใช้ `copyText` (`packages/ui`) ที่ลอง Clipboard API แล้วค่อย `execCommand('copy')` ถ้าไม่ได้ทั้งคู่ (เช่น in-app browser บางตัว) จะแสดงข้อความในกล่องให้กดค้างคัดลอกเอง ห้ามล้มเหลวเงียบ ๆ
- `isOver` เป็นจริงเฉพาะเมื่อ reveal แล้วคนไม่พอเล่นต่อ ระหว่าง reveal ปกติยังรับ `NEXT_ROUND`
- **แมตช์หลายรอบ (2026-10-21):** `SpyfallOptions.rounds` (optional, 1–20 = `MIN/MAX_MATCH_ROUNDS`, ไม่ใส่ = ไม่จำกัดเหมือนเดิม) state เก็บ `round`/`rounds` (optional เพราะห้องเก่าไม่มี) `isMatchOver` (`rules/match.ts`) = reveal ของรอบสุดท้าย แล้ว `NEXT_ROUND` จะเริ่มแมตช์ใหม่ (ล้างคะแนน `round` = 1) ไม่ต้องกลับล็อบบี้ คะแนนต่อรอบอยู่ใน `result.points` (ห้องเก่าไม่มี = 1) view มี `round`, `rounds`, `matchOver` หน้าเฉลยมีตารางคะแนนรวม (`scoreboard`, อันดับเท่ากันเมื่อคะแนนเท่ากัน `standings`) และรอบสุดท้ายประกาศแชมป์ (`champions` เสมอได้หลายคน ไม่มีใครได้แต้ม = ไม่มีแชมป์) header แสดง "รอบ n/N" (`data-testid="round"`)
- **สายลับทายจากรายการเดิม (2026-10-21):** ช่วง guessing สายลับไม่มีตารางปุ่มใหม่ แต่รายการสถานที่ (`LocationList`, `data-testid="location-list"`) ย้ายเข้าไปในแผงทาย ที่ขีดฆ่าไว้ยังอยู่ แตะ = เลือกทาย (ยืนยันก่อน) มีปุ่ม "ขีดฆ่า" สลับไปโหมดขีดต่อได้ state ขีดฆ่าจึงอยู่ที่ `SpyfallScreen` (ผูกกับ `view.round` รอบใหม่ล้างเอง) ไม่ใช่ใน `LocationList`
- **บอท (2026-10-21):** `rules/bot.ts` ช่วงโหวตโหวตสุ่มจากผู้สมัคร (ไม่ใช่ตัวเอง) สายลับทายสุ่ม ช่วงถามตอบ/reveal ไม่ทำอะไร (บอทไม่เป็น host host ต้องกดเริ่มโหวตและรอบใหม่เอง) view ไม่มีรายชื่อสถานที่ของห้อง (กันรั่ว) บอทจึงเดาจากชุดมาตรฐาน + `custom-1..20` ถ้าเดา id ที่ไม่อยู่ใน deck validate ปฏิเสธแล้วลองใหม่ tick ถัดไป ห้องที่มีแต่สถานที่สร้างเองแบบ id สูง ๆ บอทอาจทายไม่ทันเวลา (= ทายผิด) `packages/rooms/src/testing.ts` ลงทะเบียน `no-bots` (spyfall ที่ถอด `bot`) ไว้เทสต์ `bots-unsupported`
- **ไม่มีเสียงใน spyfall (2026-10-21):** เคยใส่เสียง/สั่นตามเหตุการณ์ (เริ่มรอบ, เปิดโหวต, ผลชนะ/แพ้) แล้วเอาออกตามที่ผู้ใช้ขอ เพราะเสียงสังเคราะห์ไม่เข้ากับเกม ถ้าจะใส่ใหม่ให้หาเสียงที่เข้ากับธีมก่อน โค้ดเดิมดูได้ใน git ที่ commit `775e132`
- `SpyfallView` มี:
  - `you` เป็นหนึ่งใน `spy`, `agent` (มี `locationId`, `roleId`) หรือ `spectator`
  - `vote` (รอบที่เปิดอยู่) มี `round`, `candidates`, `voted` (ใครโหวตแล้ว) และ `myVote` (บัตรของตัวเองเท่านั้น) ไม่บอกว่าคนอื่นโหวตใคร
  - `voteRounds` คือรอบที่ปิดแล้ว รวมว่าใครโหวตใคร (`null` = ไม่ได้โหวต) และ `accused` คือคนที่ถูกเลือก ทั้งสองไม่บอกว่าคนที่ถูกเลือกเป็นสายลับหรือไม่จนถึง reveal
  - `reveal` เป็น `null` จนถึง phase `reveal`
- รหัส error อยู่ใน `SpyfallError` (`not-host`, `accusation-used`, `wrong-phase` ฯลฯ)

### Spyfall data

- ชุด `batonboard-original-v1` (`data/original-v1.ts`) มี 26 สถานที่ แห่งละ 12 บทบาท มีชื่อทั้งไทยและอังกฤษ (`LocalizedText`) ส่วนใหญ่เป็นสถานที่ในชีวิตคนไทย
- `data/` เก็บชื่อที่แสดง แต่กติกาเห็นแค่ id (ผ่าน `toLocationDefs`) client หาชุดสถานที่จาก `locationSetId` ใน view ด้วย `getLocationSet`
- `@batonboard/spyfall` (root `index.ts`) export ตัวแปร `spyfall` ที่สร้างจากชุดเริ่มต้นแล้ว เป็นตัวที่ `apps/web/src/server/service.ts` ใช้ลงทะเบียนใน registry
- **บทบาทมากกว่าจำนวนคน (2026-10-19):** `deal` สับบทบาททั้งหมดแล้วแจกตามจำนวนคน บทบาทที่มากกว่า 7 จึงทำให้แต่ละรอบได้ชุดบทบาทต่างกัน ไม่จำเจ ชุดมาตรฐานจึงมีแห่งละ 12 และที่สร้างเองใส่ได้ถึง 15 (ตั้งค่าใหญ่สุดยังต่ำกว่าเพดาน body 16 KB มีเทสต์ตรวจ)
- `data.test.ts` ตรวจว่ามีอย่างน้อย 20 สถานที่ id เป็น slug ชื่อไม่ซ้ำ บทบาทอย่างน้อย 12 อย่าง (`MIN_STANDARD_ROLES`) มีชื่อไทย/อังกฤษครบ และ**ไม่ตรงกับสถานที่ของเกมต้นฉบับ** (เทียบกับรายการห้ามใช้ที่อยู่ในไฟล์เทสต์เท่านั้น ห้ามย้ายรายการนี้ไปไว้ใน data หรือ UI)
- จะเพิ่มชุดใหม่ ให้สร้างไฟล์ใน `data/` แล้วเพิ่มใน `locationSets` เทสต์ทุกข้อจะรันกับทุกชุดอัตโนมัติ

### ห้อง (`packages/rooms`) และ API

- `room.ts`: ห้องเป็น JSON ก้อนเดียว (`Room`) ทุกคำสั่งเป็นฟังก์ชันบริสุทธิ์ `(env, room, …) → Ack<Room>` ไม่รู้จัก HTTP, Redis หรือเกมใด (ได้ registry, `IdSource` และ `now` จาก `env`)
- `service.ts` (`RoomService`): ทุก request ทำ โหลด → `tick` → `authorize` → คำสั่ง → `store.put` แบบ compare-and-set ด้วย `rev` ถ้ามีคนเขียนก่อนก็ลองใหม่ (สูงสุด 5 ครั้ง แล้วตอบ `busy`)
- `version` เพิ่มเมื่อสิ่งที่ผู้เล่นเห็นเปลี่ยน (ใช้ทำ etag) ส่วน `rev` เพิ่มทุกครั้งที่เขียน รวมถึง `touch` ที่อัปเดต `lastSeen` ไม่บ่อยกว่าทุก 5 วินาที เพื่อลดการเขียน
- store: `MemoryRoomStore` (เทสต์, dev, e2e — ตรวจและเขียนใน tick เดียวกัน) และ `UpstashRoomStore` (`apps/web/src/server/upstash-store.ts` — Lua script ทำ CAS) ห้องหมดอายุเมื่อไม่มีใครแตะ 6 ชั่วโมง (`ROOM_TTL_SECONDS`)
- **ตัวตน:** `playerId` เป็นข้อมูลสาธารณะ ส่วน token เป็นความลับ store เก็บแค่ SHA-256 ของ token ผู้เล่นที่ถูกเตะได้ error `kicked` แท็บสองแท็บที่ใช้ token เดียวกันเป็นผู้เล่นคนเดียวกันและใช้ได้พร้อมกัน
- **ห้อง:** จำนวนคนไม่เกิน `maxPlayers` ของเกม ชื่อห้ามซ้ำโดยไม่สนตัวพิมพ์ (ยาว 1–20 ตัว) คนที่เข้ามากลางเกมเห็น view แบบ `spectator`
- **host:** ออกหรือถูกลบ = โอนให้คนถัดไปที่ออนไลน์ ออฟไลน์เกิน 30 วินาที (`HOST_GRACE_MS`) = โอนตอนมี request ถัดไป
- API: `apps/web/src/app/api/rooms/**/route.ts` เป็นแค่ตัวต่อ (อ่าน URL, Bearer และ JSON แล้วส่งให้ `RoomService`) จำกัด body 16 KB และตอบ `Cache-Control: no-store` ส่วน `apps/web/src/server/service.ts` เป็นที่เดียวฝั่ง server ที่อ้างชื่อเกม
- บน Vercel ถ้าไม่ได้ตั้ง Upstash env จะ throw ทันที (เก็บในหน่วยความจำไม่ได้เพราะแต่ละ request อาจไปคนละเครื่อง)

### Web (`apps/web`) และหน้าจอเกม

- Next.js 16 (App Router, Turbopack) + React 19 + Tailwind 4 คอมโพเนนต์แบบ shadcn/ui (cva + tailwind-merge) อยู่ใน `packages/ui` (เขียนเองตามแบบ shadcn ยังไม่ได้ใช้ CLI) ใช้ฟอนต์ Noto Sans Thai (ตัวละตินแบบ mono ใช้ IBM Plex Mono ผ่าน `font-mono`) และมีโหมดมืด (ค่าเริ่มต้นตามเครื่อง สลับได้ ดูหัวข้อ "ปุ่มสลับโทนมืด/สว่าง")
- `packages/ui/src/game-client.ts` เป็นสัญญาระหว่างเว็บกับหน้าจอเกม: `GameClient` มี `Screen` (ได้ `view: unknown` และ `options: unknown` ของห้อง แล้วแปลง type เอง), `Settings`, ชื่อ, จำนวนผู้เล่น, `mode` (`in-app` = เล่นบนจอได้เลย, `together` = ต้องคุยกันเอง อยู่ด้วยกันหรือ Discord/LINE) และ `icon` (pixel art เป็นแถวสตริง `#` วาดด้วย `PixelIcon`) เว็บลงทะเบียนเกมที่ `apps/web/src/games.ts` ที่เดียว
- ชื่อเกมที่แสดง `GAME_DISPLAY_NAME` อยู่ใน `packages/games/spyfall/client/messages.ts` ตอนนี้คือ "ใครคือสายลับ" / "Who's the Spy?" ข้อความของเกมอยู่ในไฟล์นั้น ข้อความของแพลตฟอร์มอยู่ที่ `apps/web/src/messages/{th,en}.ts` (เทสต์ตรวจว่า key ตรงกันและครอบคลุมรหัส error ทุกตัว)
- client import ค่าคงที่จาก `rules/constants.ts`, type จาก `rules/types.ts` และ `rules/deck.ts` เท่านั้น ไม่ import `rules/game.ts` เพื่อไม่ให้ zod ติดไปใน bundle
- **การเชื่อมต่อ:** `lib/room-client.ts` (ใช้กับ `useSyncExternalStore`) poll ห้องของแท็บนี้ เปลี่ยนหน้าแล้วไม่หลุด ความถี่ตั้งด้วย `NEXT_PUBLIC_POLL_MS` (ค่าเริ่มต้น 1000) `serverOffset = serverNow - เวลากึ่งกลางของ request` ใช้กับ `Countdown`
- **localStorage:** `batonboard:name` เก็บชื่อเล่น, `batonboard:room:<CODE>` เก็บ `{ token, playerId }` `batonboard:theme` เก็บโทนสีที่เลือก และ `batonboard:spyfall:deck` เก็บชุดสถานที่ล่าสุดของ host เปิดห้องเดิมในแท็บที่สองของเบราว์เซอร์เดียวกันจะเป็นผู้เล่นคนเดิม ถ้าจะทดสอบหลายผู้เล่นในเครื่องเดียวต้องใช้ browser context แยก
- **หน้า:** `/` หน้าหลัก (ธีม Clay × Glass ดูหัวข้อถัดไป มีแนะนำแพลตฟอร์ม, วิธีเล่น, ปุ่มเล่น, ช่องใส่รหัสห้อง และตารางเกมแยก 2 หมวดตาม `mode` เติมช่อง "เร็ว ๆ นี้" ให้เต็มแถว 4 ช่อง) → `/play/<gameId>` หน้าของเกมที่เลือก (แสดงเกมนั้นเกมเดียว + ชื่อเล่น + ปุ่มสร้างห้อง และช่อง "มีรหัสห้องแล้ว?" เข้าห้องของเพื่อน ถ้าใส่ชื่อไว้ หน้าห้องเข้าด้วยชื่อนั้นเลยไม่ถามซ้ำ) → `/r/<code>` ห้อง **เลือกเกมที่หน้าหลักที่เดียว (2026-10-20):** ปุ่ม "เล่นเลย!" เลื่อนลงไปตารางเกม (`#games`) ไม่มีหน้ารายการเกมแยก `/games` เหลือเป็น redirect ของลิงก์เก่า (`/games?game=<id>` → `/play/<id>`, `/games` → `/#games`) ช่องรหัสบนหน้าหลักไม่ถามชื่อ เพราะหน้าห้องถามเอง หน้าหลักกว้างสุด `max-w-5xl` ส่วน `/play` และ `/r` ใช้ `Column` (`components/clay-shell.tsx`) ที่จำกัดกว้าง `max-w-md`
- **ธีมแพลตฟอร์ม Clay × Glass (2026-11-29, ผู้ใช้เลือกจาก demo หลายสไตล์ และขอสีเต็มไม่ลดสี):** แทนธีม retro ของหน้าหลักและธีมม่วงครามของ `/play` กับล็อบบี้ ให้ทุกหน้านอกเกมเป็นธีมเดียวกัน แผ่นข้อมูล (`Card`, `.clay-glass`) เป็นกระจกฝ้าบนพื้นมินต์ที่มีวงสีนิ่ง ๆ ส่วนของที่กดได้ (ปุ่ม, `.clay-tile`) เป็นดินปั้นนูน ช่องกรอกเป็นหลุม ฟอนต์ Mitr (`--font-mitr`)
  - ทุกอย่างอยู่ใน `apps/web/src/app/clay.css` ใต้ `.clay` เท่านั้น ครอบด้วย `ClayShell` หน้าห้องครอบเฉพาะตอนเข้าห้อง/ล็อบบี้ **ระหว่างเล่นไม่ครอบ** แต่ละเกมจึงใช้ธีมของตัวเองบนสีกลางใน `globals.css` เหมือนเดิม ห้ามเปลี่ยนสีกลางที่ `:root` เพื่อแต่งหน้านอกเกม
  - `Button`, `Card`, `Input` ใน `packages/ui` มี `data-slot` (ปุ่มมี `data-variant`, `data-size` ด้วย) ให้ธีมจับโดยไม่ต้องแก้คอมโพเนนต์ ลิงก์ที่หน้าตาเป็นปุ่มต้องใส่ `data-slot="button"` และ `data-variant` เอง
  - สีการ์ดเกมวน 4 สีตามลำดับใน `gameClients` (`gameTone` → `data-tone`) ไม่ผูกกับเกมใด
  - ตัวหนังสือบนปุ่มส้ม/ม่วงครามเป็นสีหมึกเข้ม ไม่ใช้สีขาว (ขาวบนส้ม `#ff7b5c` คอนทราสต์แค่ราว 2.6) และ `text-primary` ใต้ `.clay` ใช้ `--clay-accent-text` ที่เข้มกว่า
  - มีโหมดมืด, แผ่นทึบเมื่อไม่รองรับ `backdrop-filter` หรือตั้ง `prefers-reduced-transparency` และไม่ขยับเมื่อ `prefers-reduced-motion` แผ่นกระจกเป็น containing block ของ `fixed` ดังนั้น popup ใน `Settings` ของเกมต้องใช้ `createPortal`
- **ปุ่มสลับโทนมืด/สว่าง (2026-12-01):** ค่าเริ่มต้นตามเครื่อง ผู้เล่นสลับเองได้ (`ThemeToggle` ใน `components/theme.tsx` อยู่ที่หน้าหลัก `/play` หน้าเข้าห้อง และล็อบบี้) จำใน localStorage `batonboard:theme` (`light`/`dark`) ถ้าสลับจนตรงกับเครื่องจะลบค่าทิ้งแล้วกลับไปตามเครื่อง ในเกมไม่มีปุ่มแต่ใช้โทนเดียวกัน (werewolf ยังใช้สีท้องฟ้าตามช่วงของเกม)
  - ผลลัพธ์อยู่ที่ `<html data-theme>` ที่เดียว (`lib/theme.ts`) `THEME_SCRIPT` ใน `<head>` ใส่ค่าก่อนหน้าเว็บแสดงจึงไม่แวบเป็นอีกโทน (เทสต์ตรวจว่าตรงกับ `resolveTheme`) `<html>` จึงต้องมี `suppressHydrationWarning` ส่วน `ThemeSync` ใน layout ดูการเปลี่ยนของเครื่อง/แท็บอื่น และเปลี่ยน `theme-color`
  - **ห้ามใช้ `prefers-color-scheme` ใน CSS หรือคอมโพเนนต์ (รวมในเกม)** ให้ใช้ตัวแปรสี, variant `dark:` (กำหนดเป็น `data-theme` ใน `globals.css`) หรือ `useTheme()` ใน `apps/web` สีมืดใน `clay.css` ใช้ `:where([data-theme='dark'])` เพื่อไม่เพิ่มน้ำหนักจนทับกฎลดความโปร่ง
- **ขอบจอบน iPhone (2026-12-01, จากภาพหน้าจอเครื่องจริงของผู้ใช้):** Safari บน iOS รุ่นใหม่แสดงหน้าเว็บใต้แถบสถานะและแถบที่อยู่ แต่ `position: fixed` ไปไม่ถึง พื้นหลังจึงขาดเป็นเส้นตรงเหนือแถบล่าง **ของที่ต้องคลุมเต็มจอห้ามพึ่ง `fixed` อย่างเดียว** ใช้ `--viewport-bleed` (จอสัมผัส 7.5rem, คอม 0 กัน scrollbar โผล่มาดันหน้า): ฉากหลังเป็น `sticky` ใน `.clay-backdrop` (`.clay` ต้องเป็น `overflow: clip` ไม่ใช่ `hidden`) ส่วนฉากเปิดเป็น `absolute` ที่ `top` ตาม `scrollY` และเนื้อหาของฉากอยู่ใน `fixed inset-0` (จอจริง) พื้นหลังของบางเกม (spyfall, poets) ยังเป็น `fixed` ตรวจใน Chrome ได้แค่ว่าเลยขอบจอจริง ต้องยืนยันบน iPhone
- **ไอคอน pixel ไม่เว้นเส้นตาราง (2026-12-01):** เส้นที่บางกว่า 1 พิกเซลจอจะหนาบางไม่เท่ากันหรือหายไปบางเส้น (เทียบ 1x, 2.6x และ 3x แล้ว) `PixelIcon` จึงวาดช่องชิดกัน ใช้กับไอคอนเกมและอวตารทุกที่
- **มาสคอตและไอคอนเว็บ (2026-11-29, ภาพจากผู้ใช้):** จิ้งจอกขาวตุ๊กตาผ้า ผ้าพันคอเขียว ถือดาบโค้งสีแดง หลังพุ่มไม้ เป็นมาสคอตของ BatOnBoard ต้นฉบับอยู่ที่ `apps/web/public/brand/mascot.webp` (800×800) **โลโก้และไอคอนหน้าจอโฮมใช้ทั้งภาพ** ไม่ซูมและไม่ตัดขอบ ตามที่ผู้ใช้ขอ (ต้องเห็นอาวุธและพุ่มไม้) **ส่วนแท็บเบราว์เซอร์ซูมที่หน้า** เพราะทั้งภาพเล็กจนมองหน้าไม่ออก: `public/brand/logo.webp` (192 แสดงที่หน้าหลัก 64px), `src/app/apple-icon.png` (180 ทั้งภาพ) และ `src/app/favicon.ico` (16/32/48 ตัดช่วงหน้า `left 72, top 14, 556×556` มุมมน เพิ่มความคมเล็กน้อย) **ไม่มี `icon.png`** เพราะเบราว์เซอร์อาจเลือกไปแสดงบนแท็บแทนภาพซูม Next ใส่แท็กของไฟล์ใน `src/app` ให้เอง ไอคอนของแต่ละเกมยังเป็น pixel art (`GameClient.icon`) ให้แยกเกมออก
- **พื้นหลังสีไหลของหน้าหลัก (2026-11-29, ทั้งมือถือและคอม):** `<ClayShell flow>` ใช้เฉพาะ `/` ส่วน `/play` กับล็อบบี้ใช้วงสีนิ่ง (เปิดค้างนาน ประหยัดแบต) และในเกมใช้ธีมเกม `flow-gradient.ts` เป็น WebGL เขียนเองราว 2.5 KB (gzip) ไม่มี library ส่วน `flow-backdrop.tsx` ตัดสินว่าจะเปิดไหม
  - ก้อนสีขอบค่อนข้างชัดแบบโคมลาวา (`smoothstep`) ตั้งใจ เพราะลองผสมสีเฉลี่ยกันแล้วจืดจนดูเหมือนภาพนิ่ง หมุนวนตามเมาส์/นิ้ว และไหลเร็วขึ้นตอนเลื่อนหน้า (นิ้วใช้ touch event เพราะ pointer event หยุดส่งเมื่อเริ่มเลื่อน)
  - ประหยัดแรงเครื่อง: ไม่เกิน 30 fps, ความละเอียด 25% และปิด `backdrop-filter` ของแผ่นกระจกระหว่างใช้สีไหล (ไม่งั้นต้องเบลอใหม่ทุกเฟรม) เครื่องที่วาดไม่ทันหยุดเป็นภาพนิ่งเอง (`data-flow="frozen"`)
  - ไม่มี WebGL ที่ใช้ GPU จริง (`failIfMajorPerformanceCaveat`), GPU หลุด หรือตั้งลดการเคลื่อนไหว/ลดความโปร่ง = เห็นวงสีนิ่ง
  - เคยใช้แพ็กเกจ `shaders` แล้วเอาออก เพราะ chunk หนัก 715 KB (บีบอัดแล้ว เทียบกับ JS เดิมของหน้าหลัก 258 KB) tree-shake ได้ไม่หมด และ `<Shader>`/`createShader` ส่ง telemetry ไป shaders.com เป็นค่าเริ่มต้น ถ้าจะใช้อีกต้องวัดขนาดและใส่ `disableTelemetry`
- **ฉากเปิดตอนเริ่มเกม (2026-11-29, ผู้ใช้เลือก "เปิดแฟ้มลับ" จากเดโม 4 แบบ):** ทุกเกมมีฉากเปิดโดยอัตโนมัติ **เกมใหม่ไม่ต้องทำอะไร** ได้หน้าโหลดกลาง (`LoadingIntro`: ไอคอนต่อทีละช่อง + ชื่อ + สีการ์ดจาก `gameTone`) ส่วนเกมที่อยากมีฉากของตัวเองใส่ `GameClient.intro` ตอนนี้มีเฉพาะ spyfall อีก 3 เกมจะทยอยทำ (ไอเดีย: boss = กระเป๋าเอกสารเปิด, poets = ม้วนกลอนกับหมึก, werewolf = พระจันทร์ลับ พระอาทิตย์ขึ้น เพราะเกมเริ่มกลางวัน)
  - **วิธีเพิ่มฉาก:** สร้าง `client/intro.tsx` ที่ default export คอมโพเนนต์รับ `GameIntroProps` เขียนลำดับด้วย `useScene(async ({ wait, move }) => …, onDone)` (`packages/ui/src/scene.ts`) แล้วใส่ `intro: { background, color, load: () => import('./intro') }` ใน `GameClient` **ต้องเป็น dynamic import** เพราะหน้าหลัก import client ของทุกเกม (ฉากแฟ้มลับ = 1.3 KB gzip และไม่โหลดที่ `/` กับ `/play`) ควรจบใน ~4 วินาที วาดด้วย CSS/SVG ไม่ใช้วิดีโอ ภาพใหญ่ หรือ library
  - ฉากไม่ได้รับ view (มีแค่ `locale`, `playerCount`) ทุกคนจึงเห็นเหมือนกันและบอกใบ้บทบาทไม่ได้ ห้ามส่งข้อมูลเกมเข้าไปเพิ่ม
  - โครงกลางอยู่ที่ `components/game-intro.tsx`: สีขยายคลุมจอ (ยังเห็นล็อบบี้) → เปลี่ยนเป็นหน้าเกมข้างใต้ (`inert`) → ฉาก → หุบเป็นวงเผยเกม แตะ/Esc ข้ามได้หลังสีคลุมจอแล้ว (กันกดปุ่มเริ่มรัวแล้วข้ามฉาก) ลดการเคลื่อนไหว = ไอคอนกับชื่อนิ่ง ๆ 0.9 วินาที
  - เล่นเฉพาะแท็บที่เห็นห้องเปลี่ยนจากล็อบบี้เป็นกำลังเล่น รีเฟรช เข้ามากลางเกม และ `NEXT_ROUND` ไม่เล่น แต่ละจออาจเริ่มห่างกัน ~1 วินาทีตาม poll และ**เวลาในเกมเดินระหว่างฉาก** (เวลาเป็นของ server)
  - **ฉากห้ามทำให้เข้าเกมไม่ได้:** โหลดไว้ตั้งแต่ล็อบบี้ ไม่ทันหรือโหลดไม่สำเร็จ = หน้าโหลดกลาง, error = เข้าเกมเลย, ค้างเกิน 8 วินาที (`MAX_MS`) หรือสลับแท็บ/แอป = เข้าเกมเลย
  - overlay ใช้ `.clay-intro` ไม่ใช้ `.clay` เพราะ `html:has(.clay)` เปลี่ยนพื้นทั้งหน้า ซึ่งข้างใต้เป็นธีมของเกม e2e: ผู้เล่นปกติแตะข้ามฉากอัตโนมัติ (`newPlayer`) เทสต์ที่จะดูฉากใช้ `createRoom(…, { watchIntro: true })` (`intro.spec.ts`, testid `game-intro` มี `data-scene` = `<gameId>`/`loading`/`still`)
- **การ์ดบทบาท (2026-10-19):** `HoldToReveal` เป็นไพ่ 3D ด้วย CSS ล้วน (ไม่มี library) กดค้าง = พลิกดูหน้าไพ่ ปล่อย = พลิกกลับ มีปุ่มเปิดค้าง/ซ่อน ปุ่มสำคัญสูงอย่างน้อย 48px และหน้าจอกว้างไม่เกิน `max-w-md`
  - หลังไพ่ต้องเหมือนกันทุกคน (ลาย + `emblem` ของเกม + `backLabel` + `hint`) ห้ามใส่อะไรที่ขึ้นกับบทบาท หน้าไพ่ (children) อยู่ใน DOM เฉพาะตอนเปิดและระหว่างพลิกกลับ (`FLIP_MS`)
  - เอียงตามนิ้ว/เมาส์ และตาม `deviceorientation` เฉพาะเครื่องที่ไม่ต้องขอ permission (Android) iOS ต้องกดอนุญาตจึงข้าม ค่าเอียงเขียนลง CSS variable (`--rx`, `--ry`, `--gx`, `--gy`) ผ่าน `requestAnimationFrame` ไม่ผ่าน React state
  - แจกไพ่ (Web Animations API) ตอน mount ซึ่งเกิดทุกต้นรอบเพราะหน้า reveal ถอดการ์ดออก
  - `prefers-reduced-motion`: ไม่เอียง ไม่แจก ไม่มีแสงสะท้อน และพลิกทันที
  - icon ของ spyfall อยู่ที่ `client/icon.ts` ใช้ทั้งใน `GameClient.icon` และบนไพ่
- **ไพ่และอนิเมชันที่ใช้ร่วมกัน (`packages/ui`):** `FlipCard` (ไพ่สองหน้า), `CardBack`, `CardFace`, `PixelAvatar` และ `prefersReducedMotion()` ห้ามใส่ `filter` (เช่น `drop-shadow`) ที่ `FlipCard` เพราะทำให้ 3D แบนจนเห็นหลังไพ่ตลอด ให้ใส่ที่ wrapper keyframes `animate-scan`, `animate-rise` และ `animate-stamp` อยู่ใน `apps/web/src/app/globals.css` ทุกที่ที่ใช้ต้องมี `motion-reduce:animate-none`
- **อวตาร:** `avatarFor(name)` สร้าง pixel art 8x8 + สีจาก hash ของชื่อ (ไม่สนตัวพิมพ์) จึงไม่ต้องเก็บใน server ใช้ในล็อบบี้และหน้าเกม
- **ธีมแฟ้มลับ (spyfall):** พื้นหลังตาราง + เส้นสแกน (`Backdrop` เป็น fixed เนื้อหาจึงต้องอยู่ใน wrapper ที่เป็น `relative`) แผงข้อมูลเป็น `Dossier` (Card + แถบชื่อแบบแฟ้ม) และ phase เป็นตราประทับ
- **โหวตและฉากเฉลย (spyfall, 2026-10-21):** ช่วงถามตอบ host มีปุ่ม "เริ่มโหวตเลย" (ยืนยันก่อน) ช่วงโหวตแต่ละคนเลือกจากปุ่มรายชื่อ (`vote-panel`, ยืนยันก่อน) รอบใหม่จากคะแนนเสมอแสดงผลรอบแรกด้วย ช่วงสายลับทายทุกคนเห็นผลโหวต (`vote-results`: คะแนน + บัตรพลิกทีละใบ `BALLOT_STEP_MS`, `vote-chosen`) สายลับเห็นแผงทาย (`spy-guess`) คนอื่นเห็น "รอสายลับทาย" reveal เป็นลำดับ `suspense` → `spy` (ไพ่พลิก) → `done` (ผล ผู้ชนะ `reveal-winners` สิ่งที่สายลับทาย และแต่ละคนโหวตใคร) มีปุ่มข้าม reduced motion ข้ามไป `done` ทันที
- **รัน dev:** `pnpm --filter @batonboard/web dev` (หรือ `web` ใน `.claude/launch.json` พอร์ต 3000) ไม่ต้องตั้งอะไร ห้องอยู่ในหน่วยความจำของ `next dev` ถ้าอยากใช้ Redis จริงให้ตั้ง Upstash env ใน `apps/web/.env.local` (ดู `apps/web/.env.example`)

### E2E (`e2e/`)

- รัน `pnpm e2e` ได้ Playwright จะเปิด `next dev` ที่พอร์ต 3100 (`distDir` เป็น `.next-e2e`, store ในหน่วยความจำ, poll ทุก 300ms) เอง จึงรันพร้อม dev server ปกติได้
- ใช้ viewport แบบ Pixel 7 ผู้เล่นแต่ละคนเป็น browser context แยก ในเครื่อง dev ใช้ Chrome ที่ติดตั้งอยู่ (`channel: 'chrome'`) ส่วน CI ใช้ Chromium ของ Playwright (ต้องรัน `pnpm --filter @batonboard/e2e exec playwright install --with-deps chromium` ก่อน)
- เทสต์อ่านข้อความจากไฟล์ข้อความจริง (`apps/web/src/messages/th.ts` และ `spyfall/client/messages.ts`) ใช้ `exact: true` กับชื่อปุ่มทุกครั้ง เพราะ "เห็นด้วย" เป็น substring ของ "ไม่เห็นด้วย" และหาองค์ประกอบด้วย `data-testid` (`room-code`, `role-spy`/`role-agent`/`role-location`/`role-name`, `vote-panel`, `vote-results`, `vote-chosen`, `spy-guess`, `reveal-winner`/`reveal-winners`/`reveal-spy`, `data-phase`) คนที่โหวตเป็นคนสุดท้ายจะไม่เห็น "โหวตแล้ว" เพราะรอบปิดทันที helper `vote` จึงรอผลโหวตแทน
- ปุ่มบนหน้าหลักและหน้าเลือกเกมกดได้หลัง hydrate แล้วเท่านั้น (state `ready`) กันกรณีกดก่อน JS พร้อมแล้วปุ่มไม่ทำอะไร ซึ่งเจอทั้งใน e2e และบนมือถือที่ช้า
- `next-env.d.ts` และ `apps/web/AGENTS.md` เป็นไฟล์ที่ Next สร้างเองและอยู่ใน `.gitignore` คำสั่ง `typecheck` ของเว็บรัน `next typegen` ก่อน `tsc`
- job `e2e` ใน CI ตั้ง `CI=true` (ใช้ Chromium, retries 1, ไม่ reuse server) ถ้าเทสต์ล้มจะอัปโหลด `e2e/playwright-report` และ `e2e/test-results` (มี trace) เป็น artifact ชื่อ `playwright-report`

### เกมที่ 2: "I'm Big Deal" (`packages/games/boss`, 2026-10-19)

- เกมเจรจาดีลแบบ I'm the Boss! (Sid Sackson) แผนเต็ม ลำดับงาน B0–B6 และเหตุผลอยู่ใน `docs/boss-plan.md` ชื่อ "I'm the Boss" ใช้ในโค้ด/เอกสารเท่านั้น ห้ามใส่ใน UI หรือ data ชื่อที่แสดงคือ "I'm Big Deal" กระดาน ค่าดีล ชื่อตระกูล และชื่อไพ่เขียนเองทั้งหมด
- ตัดสินใจแล้ว: หน้าจอใช้ React Three Fiber (3D เฉพาะโต๊ะ/กระดาน/ตัวเงิน/ลูกเต๋า ส่วนไพ่บนมือ แผงดีล และเงินเป็น 2D และมีกระดาน 2D สำรอง), `mode: 'together'`, จบเกมตามต้นฉบับ (สุ่มจบหลังดีลที่ 10–14 จบแน่นอนที่ 15, "เกมสั้น" เป็นตัวเลือก = 10 ดีล), poll ทุก 1 วินาทีเหมือนเดิม, เวลาเจรจาต่อดีลเริ่มต้น 5 นาที host ปรับได้ 1–30 นาทีหรือไม่จำกัด (`negotiationMs: null`)
- `rules/` เป็น factory `createBoss({ boardId, spaces, dealValues, endFaces })` เหมือน spyfall เทสต์ใช้กระดานจำลองใน `rules/fixtures.ts` ตระกูลเป็น id สี (`FAMILIES`) ส่วนชื่อที่แสดงจะอยู่ใน `data/`
- id ไพ่ไม่ซ้ำทุกใบ (`clan-red-1`, `travel-any-2`, `stop-10` …) เทสต์รั่วจึงค้นด้วย `"<id>"` ที่มีเครื่องหมายคำพูด view ส่งไพ่บนมือเฉพาะของตัวเอง ของคนอื่นส่งแค่จำนวน ไม่ส่งกองจั่ว
- **แผนดีลผูกมัด:** บอส `PROPOSE` ว่าตระกูลไหนมาจากนักลงทุนหรือไพ่ตระกูลใบไหน และให้ใครเท่าไหร่ (บอสได้ส่วนที่เหลือ) ผู้ร่วมดีลทุกคน `RESPOND` ตกลง → นับถอยหลัง `CLOSE_MS` 5 วินาทีแล้วปิดดีลผ่าน `onDeadline` เสนอใหม่หรือมีคนไม่ตกลงจะล้างการนับ `rules/plan.ts` (ไม่ import zod) ใช้ร่วมกับ client ได้
- ไพ่ตระกูลที่วางบนโต๊ะอยู่จนจบดีล ใช้แล้วลงกองทิ้ง ที่ไม่ได้ใช้กลับมือ จั่วครบ 3 ใบเสมอ ถ้าเกิน 12 ใบเข้า phase `discard` ให้ `DISCARD` จนเหลือ 12 พอดีแล้วจึงจบเทิร์น (เดิมจั่วไม่เกิน 12 แต่ simulation เจอว่ามือเต็มทุกคนแล้วไพ่ไม่หมุนเวียน เกมค้างเพราะไพ่ตระกูลที่ต้องใช้ติดอยู่ในกอง)
- แต้มทอยสุ่มจบเกมสุ่มไว้ตอน `DECLARE` (`deal.endRoll` ไม่อยู่ใน view) เพราะดีลปิดใน `onDeadline` ซึ่งไม่มี `rng` แล้วเปิดเผยผ่าน `lastRoll` (`kind: 'end'`) ตอนปิดดีล
- **ไพ่อิทธิพล (B2):** ลงได้เฉพาะระหว่างดีล ไปเที่ยว / ยึดดีล / ซื้อตัว (3 ใบ) ลงแล้วเข้า `deal.pending` รอ `PENDING_MS` 10 วินาทีก่อนมีผล (เดิม 6 วินาที ผู้เล่นบอกว่าน้อยไป เพราะ poll ทำให้เห็นช้าราว 1 วินาที) (ตัดสินใน `onDeadline`) ระหว่างนั้นใครถือ "เบรก!" ก็ `PLAY_STOP` ยกเลิกได้ทันที ทั้งคู่ลงกองทิ้ง เบรกไม่ต้องรอจึงไม่มีอะไรให้เบรกต่อ
  - มีไพ่รอผลได้ทีละใบ ระหว่างนั้นลงไพ่ยกเลิกได้ใบอื่น `PROPOSE` หรือ `RESPOND` ไม่ได้ (`card-pending`) แต่วางไพ่ตระกูลได้
  - ลงไพ่ใด ๆ = ล้างการตกลงและนับถอยหลังปิดดีล พอไพ่มีผลแล้วแผนเดิมไม่ผ่าน `checkPlan` (เช่น ตระกูลในแผนไปเที่ยว หรือนักลงทุนถูกซื้อตัว) แผนจะถูกล้าง
  - ไปเที่ยว: นักลงทุนถาวร → `deal.away` (ใช้ไม่ได้จนจบดีล) ไพ่ตระกูลบนโต๊ะ → ลงกองทิ้งทั้งคู่ ไพ่ประจำตระกูลใช้ได้กับตระกูลนั้น `travel-any-*` ใช้ได้ทุกตระกูลในดีล ถ้าเป้าหายก่อนมีผล = `fizzled`
  - ยึดดีล: คนลงเป็นบอสใหม่ แผนถูกล้าง เวลาเจรจาเริ่มใหม่ เทิร์นหลังดีลไปคนทางซ้ายของบอสคนล่าสุด บอสลงใส่ตัวเองไม่ได้
  - ซื้อตัว: ถ้ามีนักลงทุนในกองกลางต้องซื้อจากกองกลาง ไม่งั้นซื้อจากคนอื่น (ซื้อของตัวเองไม่ได้) ได้ถาวรทั้งเกม
  - `lastPlay` (สาธารณะ) บอกผลไพ่ล่าสุด `resolved` / `stopped` (+ `stoppedBy`) / `fizzled` และ `seq` ให้ client ทำข่าวและอนิเมชัน
- **data (B3):** กระดาน `batonboard-city-v1` (`data/city-v1.ts`) ดีลธุรกิจในเมืองไทย 16 ช่อง 6 ตระกูล (ชื่อ ธุรกิจ สี และ `symbol` ให้แยกได้โดยไม่ต้องดูสี) ยิ่งต้องใช้หลายตระกูลยิ่งได้หุ้นมาก (2 ตระกูล 2–3 หุ้น … ครบ 6 ตระกูล 10 หุ้น) เงินหน่วยละ 1,000 บาท (`moneyUnit`) แสดงเป็น `k` เช่น `1,250k` (`kilos` ใน `client/logic.ts` — เดิมแสดงเป็นล้านแล้วอ่านยาก) ราคาหุ้นดีลแรก 10k ถึงดีลที่ 15 = 50k โอกาสจบหลังดีลที่ 10–14 = 1/6 … 5/6 `toBossConfig` ตัดชื่อออกก่อนส่งให้กติกา และ root `index.ts` export `boss` ที่สร้างจากกระดานนี้
- `data/data.test.ts` ตรวจชื่อ/สี/สัญลักษณ์ไม่ซ้ำ ดีลที่ใช้หลายตระกูลได้หุ้นมากกว่า ทุกตระกูลอยู่ในอย่างน้อย 6 ดีล (ต้องมีอย่างน้อย 4) และไม่มีชื่อเกมต้นฉบับ
- `simulate.test.ts` เล่นเกมด้วยผู้เล่นสุ่ม 240 เกม (3–6 คน) + เกมสั้น 40 เกม ตรวจว่าทุกเกมจบ ไพ่ครบ 98 ใบตลอด เงินรวมเท่ากับเงินจากดีลที่ปิด ทุกช่องปิดได้จริง และเฉลี่ย 11–13 ดีล (ตอนบันทึก: มัธยฐาน 16 เทิร์น p90 38 เทิร์นต่อเกม) แก้กติกาหรือกระดานแล้วให้ดูเทสต์นี้เป็นหลัก
- **client 2D (B4):** ลงทะเบียนแล้วใน `apps/web/src/games.ts` และ `server/service.ts` (`mode: 'together'`, `layout: 'wide'`)
  - กระดานเป็นตาราง 5×5 ที่ขอบมีพอดี 16 ช่อง (`ringCell` ใน `client/logic.ts`) กลางตารางแสดงราคาหุ้น ลูกเต๋าล่าสุด และกองไพ่ แตะช่องเพื่อดูเงื่อนไข
  - แถบผู้เล่นบนสุด (`player-chip`: เงิน, ตระกูลที่ถือ, จำนวนไพ่, 👑 บอส) → ข่าวดีลล่าสุด → กระดาน → แผงตามสถานการณ์ (เทิร์น / ดีล / ผลจบเกม) → ไพ่บนมือ บนจอกว้าง (`lg`) กระดานอยู่ซ้าย แผงอยู่ขวา
  - แผงดีลของบอส (`plan-editor`) เริ่มจาก `autoPlan` (แหล่งแรกที่มีของทุกตระกูล) เลือกแหล่งด้วย select และปรับส่วนแบ่งด้วยปุ่ม ± ทีละ 1k (`SHARE_STEP` = 1 หน่วย เดิม 5k แล้วเจรจาละเอียดไม่ได้) หรือแตะช่องจำนวนแล้วพิมพ์เอง (`data-testid="share"`) คนอื่นเห็นแผน (`plan`) พร้อมสถานะตอบ และปุ่มตกลง/ไม่ตกลงถ้าอยู่ในแผน
  - ไพ่ที่รอผลแสดงเป็นแถบเตือน (`pending`) พร้อมปุ่ม "เบรก!" ถ้าถือไพ่เบรก แตะไพ่บนมือเพื่อดูคำอธิบายและลงไพ่ (`cardUse` ตัดสินว่าแสดงปุ่มอะไร server ตรวจซ้ำเสมอ)
  - ตระกูลมีสัญลักษณ์ emoji (`SYMBOLS` ใน `client/ctx.ts`) คู่กับสี ให้แยกได้โดยไม่ต้องดูสี
- **แพลตฟอร์ม:** `GameClient.layout` (`'narrow'` ค่าเริ่มต้น / `'wide'`) หน้าห้องขยายเกมแบบ `wide` ออกนอกคอลัมน์ `max-w-md` ได้สูงสุด 64rem (ล็อบบี้ยังแคบเหมือนเดิม) และ `createRoom` ใน e2e รับ id เกมได้ (เปิด `/play/<id>` ค่าเริ่มต้น `spyfall`)
- e2e `e2e/tests/boss.spec.ts` (3 คน ทุกตระกูลมีเจ้าของ แผนเริ่มต้นจึงครบเสมอ): ทอย → ประกาศ → เสนอ → ตกลง → เงินเข้าทุกจอ, รีเฟรชกลางดีล, บอสยอมแพ้ ส่วนไพ่อิทธิพลทดสอบใน unit test เพราะไพ่บนมือสุ่ม
- **โต๊ะ 3D (B5):** `client/scene/scene.tsx` ใช้ `three` + `@react-three/fiber` + `@react-three/drei` (เฉพาะ `OrbitControls`) โหลดด้วย `React.lazy` เฉพาะตอนแสดงแบบ 3D หน้าอื่นจึงไม่ช้าลง
  - 3D เป็นค่าเริ่มต้นเมื่อเครื่องมี WebGL และไม่ได้ตั้ง `prefers-reduced-motion` ปุ่มใต้กระดานสลับ 3D/2D ได้ จำไว้ใน localStorage `batonboard:boss:view` (`'3d'`/`'2d'`) ไม่มี WebGL = 2D เสมอ ก่อน mount แสดงกล่องเปล่า (ไม่ render 3D ฝั่ง server)
  - ฉากวาดจาก view อย่างเดียว: โต๊ะ, 16 ช่อง (ตระกูลเป็นจุดสี ตัวเลือกเป็นวงแหวน หุ้นเป็นเหรียญซ้อน ช่องที่ปิดมีป้ายทองวางทับ), กองป้ายดีลที่เหลือ, ตัวเงินกระโดดทีละช่องตามทาง (`markerPath`), ลูกเต๋ากลิ้งแล้วหยุดที่แต้มจาก server (`dieRotation` + `DIE_FACES` เทสต์ด้วยคณิตของ three), ไพ่ตระกูลบนโต๊ะ, ไพ่ที่รอผลลอยหมุนกลางโต๊ะ และที่นั่งรอบโต๊ะ (ตัวเองอยู่ด้านหน้าเสมอ: กองเหรียญตามเงิน ไพ่คว่ำตามจำนวน ป้ายนักลงทุน วงแหวนทองบนหัวบอส)
  - `frameloop="demand"` + `invalidate()` ระหว่างอนิเมชัน จึงไม่กินแบตตอนนิ่ง `dpr` สูงสุด 2 ไม่มีเงา real-time reduced motion = ตัวเงินและลูกเต๋าไปที่ใหม่ทันที ไพ่ไม่หมุน
  - ข้อความทั้งหมดเป็น DOM: HUD มุมบน (ราคาหุ้น ดีลที่ปิด ลูกเต๋า `last-roll` กองไพ่) และป้ายชื่อที่นั่ง (`data-seat`) ที่ `LabelTracker` ฉายตำแหน่งแล้วเขียน `style.transform` ใน `useFrame` **ห้ามใช้ `<Html>` ของ drei** เพราะแต่ละอันสร้าง React root ของตัวเองแล้ว unmount ระหว่าง render (error เต็ม console)
  - มือถือ: element ที่ OrbitControls ผูก (div ห่อ canvas ของ R3F ไม่ใช่ canvas) ถูกตั้ง `touch-action: pan-y` ทับ ปัดขึ้นลงจึงเลื่อนหน้าได้ ปัดซ้ายขวาหมุนกล้อง (จำกัดมุม ±0.9 rad) แตะช่องเพื่อดูรายละเอียดเหมือน 2D
- **ขัดเกลา (B6):**
  - วิธีเล่นแบบย่อ (`client/how-to-play.tsx`, `<details>` พับได้) อยู่ทั้งในตั้งค่าห้องของล็อบบี้ (ทุกคนเห็น อ่านได้ก่อนเริ่ม) และบนสุดของหน้าเกม ข้อความอยู่ใน `messages.help` คำอธิบายไพ่ใช้ `cards.help` ชุดเดียวกับตอนแตะไพ่
  - เสียง/สั่น: `eventsBetween(prev, next)` (`client/events.ts` บริสุทธิ์ มีเทสต์) หาเหตุการณ์จาก view สองครั้งติดกัน (ทอย, ปิดดีล/ได้เงิน, ดีลล่ม, มีไพ่รอผล, โดนเบรก, ถึงตาตัวเอง, ชนะ/แพ้) view แรกหลังเปิดหน้าไม่นับ จึงไม่ดังตอนรีเฟรช `useGameSounds` เล่นสูงสุด 2 เสียงตามลำดับความสำคัญ
  - ผลจบเกม: เปิดอันดับจากท้ายขึ้นไปทีละคน (`animate-rise` + delay) ประทับชื่อผู้ชนะ (`animate-stamp`) แล้วเหรียญร่วง (`CoinRain` สุ่มตำแหน่งหลัง mount + Web Animations API) reduced motion = ไม่มีอนิเมชัน ซ่อนไพ่บนมือเมื่อจบเกม
- **เสียงและการสั่นของแพลตฟอร์ม (`packages/ui/src/feedback.ts`):** `play(cue)` (`tap`, `dice`, `coins`, `alert`, `turn`, `win`, `lose`) สังเคราะห์เสียงด้วย Web Audio ไม่มีไฟล์เสียง และสั่นด้วย `navigator.vibrate` (Android) ปิด/เปิดที่เดียวทั้งแพลตฟอร์มด้วย `SoundToggle` จำใน localStorage `batonboard:sound` (`'on'`/`'off'`, ค่าเริ่มต้นเปิด) `useFeedback` ปลุก AudioContext ตอนแตะจอครั้งแรกเพราะเบราว์เซอร์ไม่ยอมเล่นเสียงก่อนผู้ใช้แตะ ตอนนี้ใช้เฉพาะ I'm Big Deal (spyfall เอาออกแล้ว ดูหัวข้อ Spyfall rules)
- **บอททดสอบ (2026-10-21):** ไว้ทดสอบเกมคนเดียว (เช่น บนมือถือจริง) ไม่ได้ตั้งใจให้เล่นเก่ง
  - engine: `GameDefinition.bot?(view, rng, now)` เลือก action จาก **view ของบอทเอง** (เห็นเท่าผู้เล่นคนหนึ่ง โกงไม่ได้) action ยังผ่าน `actionSchema` → `validate` เหมือนคนจริง เกมที่ไม่มี `bot` เพิ่มบอทไม่ได้ (`bots-unsupported`) มีทั้ง boss และ spyfall (`rules/bot.ts` ของแต่ละเกม)
  - ห้อง: บอทเป็น `StoredPlayer` ที่มี `bot: true` และ `tokenHash` ว่าง (ไม่มี token ยืนยันตัวไม่ได้) ออนไลน์ตลอด ไม่รับ host ต่อ เหลือแต่บอท = ลบห้อง เพิ่มได้เฉพาะ host ในล็อบบี้ (`POST /api/rooms/<code>/bot` `{ name }`) เอาออกด้วย kick snapshot บอก `players[].bot` และ `room.botsAllowed`
  - บอทเล่นใน `tick` (ไม่มี timer): เมื่อห้องนิ่ง (`updatedAt`) ครบ `BOT_DELAY_MS` 1.5 วินาที บอทตัวแรกที่มี action ผ่าน validate เล่น 1 action แล้วรอใหม่ คนดูทันและกดแทรกได้ ห้องจึงเดินเมื่อมีคน poll อยู่เท่านั้น rng ของบอทผสม `now` เข้าไป ไม่งั้นห้องที่ไม่เปลี่ยนได้การตัดสินใจเดิมทุก tick
  - UI: ปุ่ม "เพิ่มบอททดสอบ" ในล็อบบี้ซ่อนไว้ เปิดด้วย `?bots=1` ใน URL ห้อง (`/r/<code>?bots=1`) ใช้ได้ทั้ง production ส่วน API ไม่ได้ซ่อน (ไม่มีข้อมูลลับ แค่ host เพิ่มผู้เล่นได้)
  - บอท boss: ทอย → ประกาศเมื่อตระกูลที่ช่องต้องใช้มีนักลงทุนหรือไพ่บนมือครบ ไม่งั้นจั่ว, วางไพ่ตระกูลที่ดีลยังขาด, บอสเสนอแผน `autoSlots` แบ่งเท่า ๆ กัน (มีคนไม่ตกลง = เพิ่มให้ 10% ของดีล เกินมูลค่าก็ยอมแพ้), ตกลง 90%, เบรกไพ่คนอื่น 35% และลงไพ่อิทธิพลบ้าง 8% ต่อครั้ง `rules/bot.test.ts` ให้บอทเล่นกันเองจนจบ 30 เกมและต้องไม่มี action ที่ validate ไม่ผ่าน
- **ปรับหลังลองเล่น (2026-10-21):**
  - กระดาน 2D สูงขึ้น (แถวละอย่างน้อย 6.5rem) แต่ละช่องแสดงชื่อ จุดสีตระกูลที่ต้องมี กรอบประ "+n" ของตระกูลให้เลือก และเงินรวม (ราคาหุ้นตอนนี้ × หุ้น) โต๊ะ 3D ดึงกล้องเข้าใกล้ (`[0, 8.6, 6.4]`) ย่อวงที่นั่ง และมีป้ายเงินรวมบนแต่ละช่อง (DOM + `LabelTracker` แบบเดียวกับป้ายชื่อ) บนจอกว้างกระดานกว้าง 3 ส่วน แผงขวา 2 ส่วน
  - แตะช่องไหนก็ได้ → popup (`SpaceDetail`, `data-testid="space-detail"`) เงินรวมตัวใหญ่ + สูตร หุ้น × ราคา, ตระกูลที่ต้องมี/ให้เลือก พร้อมคนถือนักลงทุนและจำนวนไพ่ตระกูลบนมือเรา popup ใช้ `createPortal` ไป `document.body` เพราะหน้าห้องมี transform ครอบเกม ทำให้ `fixed` อิงกรอบนั้นแทนจอ (boss จึงมี `react-dom` เป็น peer dependency)
  - ไพ่ (`CardFace` ใน `client/hand.tsx`) ใหญ่ขึ้น (96×128) ไพ่อิทธิพลแต่ละชนิดมีสีและสัญลักษณ์ของตัวเอง (`CARD_STYLE`) พร้อมผลสั้น ๆ (`cards.short`) แถบไพ่รอผลแสดงหน้าไพ่ด้วย ภาพพื้นหลังอยู่ที่ `CARD_ART` (`client/card-art.ts`) ไฟล์ใน `apps/web/public/games/boss/cards/` ตอนนี้เป็น low poly SVG ที่สร้างด้วย `node scripts/boss-card-art.mjs apps/web/public/games/boss/cards` (ไปเที่ยว = เครื่องบิน, ยึดดีล = มงกุฎ, ซื้อตัว = แม่เหล็ก, เบรก = ป้ายหยุด) เปลี่ยนเป็นภาพวาดเองได้โดยแก้ path ไพ่ตระกูลไม่มีภาพ (ใช้สีและสัญลักษณ์ของตระกูล)
  - ~~ชื่อตระกูลตั้งเองได้~~ (เอาออก 2026-11-05 ตามที่ผู้ใช้ขอ เพราะไม่มีผลกับกติกา ใช้การเลือกสีตระกูลในล็อบบี้แทน) ห้องเก่าที่ options ยังมี `familyNames` ใช้ได้ เพราะ zod ตัด key ที่ไม่รู้จักทิ้ง
- **เทียบกติกาต้นฉบับอีกรอบ (2026-10-21, จาก ultraboardgames):** จำนวนไพ่ ตั้งต้น ลำดับเทิร์น ไพ่อิทธิพล และการจบเกมตรงแล้ว แก้ 2 ข้อที่ยังต่าง:
  - **ไพ่เกิน 12 ใบ ลงชุดซื้อตัวแทนการทิ้งได้:** phase `discard` เจ้าของเทิร์น `PLAY_RECRUIT` ได้ ไพ่รอผลอยู่ที่ `state.pending` (นอกดีล, optional เพราะห้องเก่าไม่มี field นี้) รอเบรก `PENDING_MS` เหมือนในดีล ระหว่างนั้น `DISCARD` ไม่ได้ (`card-pending`) มีผลหรือโดนเบรกแล้วมือเหลือ 12 พอดี จึงจบเทิร์นเลย view ส่ง `pending` (สาธารณะ) client ใช้ `pendingPlay(view)` รวมทั้งสองที่
  - **บอสควักเงินตัวเองจ่ายเพิ่มได้:** `checkPlan` รับ `budget` = เงินดีล + เงินของบอส (เดิมจำกัดแค่เงินดีล) ส่วนแบ่งเกินเงินดีลได้ไม่เกินที่บอสมี เงินจึงไม่ติดลบ แผงดีลแสดง "บอสควักเงินตัวเองจ่ายเพิ่ม …"
  - **กติกาบ้าน (2026-11-05): ต้องทอยก่อนเสมอ** ต้นเทิร์นประกาศดีลช่องเดิมโดยไม่ทอยไม่ได้ (`DECLARE` ได้เฉพาะ phase `moved`) ตามที่ผู้ใช้ขอ
  - ที่ยังต่างโดยตั้งใจ: ตำแหน่งตัวเงินเริ่มต้นสุ่ม (ต้นฉบับให้คนทางขวาวาง), มีเวลาเจรจา (ต้นฉบับไม่มี host ตั้งไม่จำกัดได้), ปิดดีลด้วยแผนบนจอ + ทุกคนกดตกลง (ต้นฉบับพูด "going once, going twice") และหน้าลูกเต๋าจบเกมเป็นค่าที่ตั้งเอง (ต้นฉบับพิมพ์หลังการ์ดดีล)
- **เลือกสีตระกูลเองในล็อบบี้ (2026-11-05):** ใต้ชื่อผู้เล่นแต่ละคนมีปุ่ม "สุ่ม" + สี 6 ตระกูล (`client/family-pick.tsx`) เลือกของตัวเองได้ host เลือกแทนบอทได้ สีที่คนอื่นเลือกแล้วกดไม่ได้ (✕) ไม่เลือก = สุ่ม ตอนเริ่มเกม `dealInvestors` ให้ตระกูลที่เลือกก่อน ที่เหลือแจกตามลำดับที่สับ (เล่น 3 คน ตระกูลที่ 2 สุ่ม) ไม่มีใครเลือก = ผลเหมือนเดิมทุกประการ
- B0–B6 เสร็จตามแผน ยังไม่ได้ทดสอบบนมือถือจริง (FPS ของโต๊ะ 3D, เสียงบน iOS ที่ต้องปลดล็อกด้วยการแตะ)

### เกมที่ 3: "หมู่บ้านแห่งกวี" (`packages/games/poets`, 2026-10-27)

- spyfall อีกเวอร์ชันสำหรับห้องเรียนภาษาไทย (ผู้ใช้ส่งกติกาและประโยคมา) id `poets` ชื่อที่แสดง "หมู่บ้านแห่งกวี" / "Village of Poets" (เดิม "เมืองแห่งกวี") `mode: 'together'` ผู้เล่น 3–6 คน ธีม: มีฆาตกรต่อเนื่องแฝงตัวในหมู่บ้าน ผู้ใหญ่บ้านเรียกทุกคนมาหา "กวีฆาตกร" (ในโค้ดยังเรียก `spy`)
- **หมู่บ้าน = หนึ่งรอบของต้นฉบับ (2026-10-27):** `PoetsConfig.villages` แต่ละหมู่บ้าน (`VillageDef`) มีโวหารของหมู่บ้าน (= "ชื่อหมู่บ้าน") ประโยคที่ถูก 5 ประโยค และข้อหลอก (`decoys`, `DecoyDef` มีโวหารของตัวเอง) กวีในหมู่บ้านได้ประโยคที่ถูกคนละประโยค (ผู้เล่นน้อยกว่า 6 สุ่มมา n−1 ประโยค) กวีฆาตกรได้ข้อหลอก การ์ดแสดงชื่อหมู่บ้าน (ชื่อโวหาร) + ประโยค ฆาตกรเห็นชื่อหมู่บ้านตามโวหารของข้อหลอก (host ซ่อนชื่อได้ `hideFigure`) **ฆาตกรไม่รู้ตัวว่าเป็นฆาตกร** view ของทุกคนมีโครงสร้างเดียวกัน
- data (`data/sentences.ts`, `VILLAGES`): 6 หมู่บ้านตามที่ครูส่งมา อุปมา, สัทพจน์, บุคคลวัต, อติพจน์, สัญลักษณ์, นามนัย ข้อหลอกเป็น อุปลักษณ์/อุปมา/ปฏิพากย์/อวพจน์/อวพจน์/ปฏิพากย์ ตามลำดับ (โวหารตามที่ครูกำกับ แม้บางข้อจะตีความได้หลายแบบ) ชื่อโวหารทั้ง 9 อยู่ใน `data/figures.ts` พร้อม `VILLAGE_FIGURES` (รายชื่อหมู่บ้านที่แสดงในตั้งค่า เทสต์ตรวจว่าตรงกับ `VILLAGES`)
- **host เลือกหมู่บ้านเอง (2026-10-27):** เมื่อ host ดำเนินเกม ทุกรอบเริ่มที่ phase `choosing` (ยังไม่แจกไพ่ นักเรียนเห็น "รอผู้ดำเนินเกมเลือกหมู่บ้าน") host กดเลือกหมู่บ้าน (`choose-village`) หรือ "สุ่มหมู่บ้าน" → `CHOOSE_VILLAGE { village: id | null }` แล้วจึงแจก null = สุ่มจากที่ยังไม่ได้เล่นและไม่ซ้ำรอบก่อน เลือกหมู่บ้านที่เล่นแล้วซ้ำได้ (ปุ่มขึ้น ✓ เล่นแล้ว จาก `you.played`) id หมู่บ้าน = id โวหาร (เทสต์ตรวจ) เพราะ client ส่งจาก `VILLAGE_FIGURES` ไม่เก็บในตั้งค่าห้องเพราะ options เป็นข้อมูลสาธารณะ นักเรียนจะรู้หมู่บ้านล่วงหน้า host เล่นด้วย (`hostPlays`) = สุ่มแจกทันทีเหมือนเดิม
- phase: `choosing` (เฉพาะ host ดำเนินเกม) → `reading` (อ่านออกเสียงตาม `order` ที่สุ่ม คนที่ถึงตากด `READ_DONE` หรือ host กดให้ ประโยคที่อ่านแล้วขึ้น `readLines` สาธารณะ ไม่มี deadline) → `discussion` (`discussionMs` ค่าเริ่มต้น 1 นาที ปรับ 15 วิ–10 นาที host `START_VOTE` ได้) → `voting` (เหมือน spyfall: ลับ, plurality, เสมอโหวตใหม่ครั้งเดียว) → `reveal` ทันที ไม่มีช่วงฆาตกรทาย
- คะแนน: จับฆาตกรได้ = หมู่บ้านปลอดภัย กวีทุกคนที่ไม่ใช่ฆาตกร +1 · ไม่ได้ (รวมเสมอ) = หมู่บ้านถูกลงโทษ ฆาตกร +1 แมตช์ค่าเริ่มต้น 6 รอบ (`DEFAULT_MATCH_ROUNDS` หมู่บ้านละรอบ) ปรับได้เหมือน spyfall
- **ประโยคอยู่ใน config ของกติกา (ต่างจาก spyfall):** ข้อความบอกโวหารได้ ถ้า client โหลด data เองจะรู้จาก bundle ว่าประโยคไหนเป็นข้อหลอก view จึงส่งข้อความ (ไม่ส่ง id ประโยค) ส่วน client import ได้แค่ `data/figures.ts` ESLint ห้าม `client/` import `data/sentences` หรือ root ของ package
- `SentenceDef.also` = โวหารอื่นที่ประโยคเข้าได้ด้วย (ที่ครูกำกับ "ได้สองอัน") แสดงตอนเฉลยเท่านั้น `note` แสดงตอนเฉลยเท่านั้น (เช่น นามนัย "หมายถึง …")
- รอบใหม่เล่นหมู่บ้านที่ยังไม่ได้เล่นในแมตช์ (`used` เก็บ id หมู่บ้าน ครบแล้วเริ่มนับใหม่โดยไม่ซ้ำรอบก่อน) state มี `village` (optional เพราะห้องเก่าไม่มี)
- บอท: ถึงตาอ่านก็กดอ่านจบ โหวตสุ่ม ไม่เป็น host
- **เพลงประกอบ (2026-10-27):** เพลงจาก YouTube ที่ครูเลือก (`TRACKS` ใน `client/music.tsx`) ช่วงอ่านกลอน / ช่วงคุย / เฉลยถูก (`winner: 'village'`) / เฉลยผิด (`'spy'`) ช่วงเลือกหมู่บ้านและโหวตเงียบ (`trackFor`) เล่น**บนจอ host เท่านั้น** (จอโปรเจกเตอร์ ไม่ให้มือถือทุกเครื่องดังพร้อมกัน) ผ่าน YouTube IFrame Player API ไม่ดาวน์โหลดไฟล์เสียง ตัวเล่นต้องมองเห็นได้ตามเงื่อนไขของ YouTube จึงเป็นกล่อง `music` ท้ายจอ (ซ่อนเมื่อไม่มีเพลง) ช่วงอ่านและคุยวนซ้ำ ปิด/เปิดจำใน localStorage `batonboard:poets:music` e2e บล็อก YouTube ใน `newPlayer` (`context.route`) เบราว์เซอร์อาจไม่ยอมเล่นอัตโนมัติจนกว่าจะแตะหน้าเว็บ แต่ host กดปุ่มเลือกหมู่บ้านก่อนเพลงแรกเสมอ
- **host เป็นผู้ดำเนินเกม (2026-10-27, ค่าเริ่มต้น):** สำหรับครูที่ขึ้นจอ ผู้เล่น 3–6 คน + host 1 (ห้องรับได้ 7) host ไม่ได้ไพ่ ไม่โหวต ไม่ได้แต้ม แต่ view เป็น `you: { role: 'moderator', cards }` (ประโยค โวหาร และใครเป็นสายลับของทุกคน) หน้าจอซ่อนไว้ก่อน กด "เปิดดูไพ่ทุกคน" (`moderator-panel`) เผื่อจอขึ้นโปรเจกเตอร์ host กด "<ชื่อ> อ่านจบแล้ว" ให้ทีละคนได้ ส่วนเริ่มโหวต/รอบใหม่เหมือนเดิม (`validate` ยอมให้ host ที่ไม่อยู่ใน `players` ทำ action ของ host ยกเว้น `VOTE`) ตั้ง `hostPlays: true` = host เล่นด้วยแบบเดิม state เก็บ `moderator` (optional เพราะห้องเก่าไม่มี) ถ้า host ออกกลางเกม host ใหม่เป็นผู้เล่นคนหนึ่งแต่ไม่เห็นไพ่ทุกคน
- **ตัวเลือกส่วนตัวในล็อบบี้ (แพลตฟอร์ม, 2026-11-05):** `GameDefinition.lobbyPick = { schema, unique }` ผู้เล่นเลือกค่าของตัวเอง (`POST /api/rooms/<code>/pick` `{ pick, playerId? }`, `pick: null` = ไม่เลือก, `playerId` = host เลือกแทนบอทเท่านั้น) เฉพาะในล็อบบี้ ผ่าน `checkPick` (schema + ห้ามซ้ำ → `pick-taken`) เกมที่ไม่มี = `picks-unsupported` ห้องเก็บใน `room.picks` (optional) ลบเมื่อออก/ถูกเตะ snapshot ส่ง `room.picks` (สาธารณะ) `startGame` ตรวจซ้ำ (`validPicks`: เฉพาะคนที่เล่น ผ่าน schema ไม่ซ้ำ) แล้วส่งเข้า `setup` ทาง `ctx.picks` หน้าจอเป็น `GameClient.LobbyPick` (ล็อบบี้วางไว้ใต้ชื่อแต่ละคน `data-testid="lobby-pick"`) ตอนนี้ใช้ใน I'm Big Deal (สีตระกูล)
- **แพลตฟอร์ม:** `GameDefinition.hostModerates?(options)` = host ไม่ร่วมเล่น `startGame(…, host)` ตัด host ออกก่อนตรวจจำนวนผู้เล่นและเรียก `setup(players, options, rng, now, { moderator })` ห้องรับคนได้ `roomCapacity` = `maxPlayers + 1` และ `GameClient.hostModerates` ให้ล็อบบี้นับผู้เล่นโดยไม่รวม host (ป้าย "ผู้ดำเนินเกม") เกมอื่นไม่ได้ตั้งจึงเหมือนเดิม **เลือกคนอื่นเป็นผู้ดำเนินเกมได้ (2026-11-20):** `GameDefinition.moderatorFor?(options)` คืน id ผู้เล่นที่ host เลือก (`pickModerator` ใน `runner.ts`: คนนั้นต้องอยู่ในห้อง ไม่งั้น host) `GameClient.moderatorFor` ให้ล็อบบี้ติดป้ายถูกคน ตอนนี้ใช้ใน werewolf

### เกมที่ 4: "มนุษย์หมาป่า" (`packages/games/werewolf`, 2026-11-20)

- เกมมนุษย์หมาป่าแบบดั้งเดิม (เกมพื้นบ้านตระกูล Mafia) id `werewolf` ชื่อที่แสดง "มนุษย์หมาป่า" / "Werewolves" `mode: 'together'` ผู้เล่น 5–16 คน server เป็นผู้เล่าเรื่องเอง (แจกไพ่ ปลุกแต่ละบทบาท นับโหวต) ผู้เล่นถกเถียงกันเองตอนกลางวัน ไม่มีแชต ชื่อบทบาท ค่าแต้ม และชุดแนะนำเขียนเองทั้งหมด ไม่อ้างชื่อเกมเชิงพาณิชย์ใด ๆ
- โครงเหมือนเกมอื่น: `rules/` (บริสุทธิ์ + เทสต์) และ `client/` ไม่มี `data/` เพราะบทบาทเป็นโค้ด (`rules/roles.ts` ไม่ import zod client ใช้ร่วมได้) ส่วนชื่อ/คำอธิบายอยู่ใน `client/messages.ts` และ emoji ใน `ROLE_EMOJI`
- **บทบาท (28 แบบ, `ROLES`, แต้มตามตารางที่ผู้ใช้ส่งมา online-station.net/entertainment/690636 วันที่ 2026-11-26):** ตั้งค่าแบ่งเป็นแท็บตามฝ่าย (`deck-tab` `data-team`: ฝ่ายชาวบ้าน / ฝ่ายหมาป่า / อิสระ) บทบาทที่เพิ่มรอบนี้: ญาณทิพย์ `aura` +3 (ส่องว่ามีพลังพิเศษไหม `looksSpecial`), เทพผู้รู้แจ้ง `mystic` +9 (ส่องเห็นบทบาทจริง), ศิษย์ผู้หยั่งรู้ `apprentice` +4 (ส่องหมาป่าได้เมื่อผู้หยั่งรู้ตาย), นายกเทศมนตรี `mayor` +2 (เสียงนับ 2 ทั้งเสนอชื่อและยืนยัน `weight` — `eligible` ใน view จึงเป็นจำนวนเสียงไม่ใช่จำนวนคน), ภราดรแห่งเมสัน `mason` +2 (สูงสุด 3 รู้จักกันเอง), นักบวช `priest` +3 (อวยพรครั้งเดียว `blessed` กันการกำจัดครั้งถัดไปทั้งกลางคืนและประหาร event `blessed`), หนุ่มถึก `toughguy` +3 (โดนกัดแล้วตายเช้าวันถัดไป `wounded`), ผู้ป่วยติดเชื้อ `diseased` +3 (โดนกัดตาย คืนถัดไปหมาป่ากด `dream` `wolvesSick`), ผู้รักสันติ `pacifist` −1 / ไอ้ทึ่ม `idiot` +2 (โหวตยืนยันได้แค่ไม่ประหาร/ประหาร), แม่หมอ `oldhag` +1 (ไล่ออก 1 วัน `banished` โหวตไม่ได้ ถูกเสนอชื่อไม่ได้), ผู้เผยตัวตน `revealer` +4 (ชี้หมาป่าถูก = หมาป่าตาย ผิด = ตัวเองตาย สาเหตุ `revealed`), ผู้ต้องคำสาป `cursed` −3 (โดนกัดกลายเป็นหมาป่า `roles` เปลี่ยนจริง), ลูกหมาป่า `wolfcub` −8 (นับเป็นหมาป่า `isWolfRole` ตายแล้วคืนถัดไปฝูงกัด 2 คนที่ได้เสียงมากสุด `cubRage`), นางปีศาจ `sorcerer` −3 (ฝ่ายหมาป่า ส่องหาผู้หยั่งรู้ ไม่นับเป็นหมาป่า หมาป่าไม่รู้จัก) ผลการส่องทุกแบบเก็บใน `inspections` (`Inspection`: `by`, `kind`, `yes`, `role`) แต่ละคนเห็นแค่ของตัวเอง ยังไม่ได้ทำ (ต้องมีที่นั่ง/แชต/ฝ่ายใหม่): ขี้เมา, นักสืบ P.I., ตัวป่วน, พรายกระซิบ, ภูตจำแลง, หมาป่าเดียวดาย, อันธพาล, แวมไพร์, เจ้าลัทธิ, มือระเบิด, จ่าฝูง, นักสะกดจิต · บทบาทเดิม: ชาวบ้าน +1, หมาป่า −6 (สูงสุด 5 ตัว), ผู้หยั่งรู้ +7 (ส่องรู้ทันทีว่าเป็นหมาป่าไหม), บอดีการ์ด +3 (id `doctor`, ปกป้องตัวเองได้ ห้ามซ้ำกับคืนก่อน — ผู้ใช้เลือกแบบนี้ 2026-11-27 ต่างจากตารางในเว็บที่ห้ามปกป้องตัวเอง), แม่มด +4 (ยาชุบ/ยาพิษอย่างละ 1), นักล่า +3 (id `hunter`, ตายแล้วยิงสวน), กามเทพ −3 (คืนแรกผูกคู่รัก ตายตามกัน), เจ้าชาย +3 (รอดการประหารครั้งแรก), ลูกครึ่งมนุษย์หมาป่า −1 (id `lycan`, เดิมชื่อผู้ต้องสาป ชาวบ้านที่ส่องแล้วเหมือนหมาป่า), คนทรยศ −6 (ฝ่ายหมาป่า รู้จักหมาป่าแต่หมาป่าไม่รู้จัก ส่องแล้วเหมือนคน), ตัวตลก −2 (ชนะคนเดียวถ้าถูกประหาร), จอมเวท +1 (ทุกคืนสาปใบ้ 1 คน วันรุ่งขึ้นคนนั้นห้ามพูด แต่ยังโหวตได้ `silenced` ระบบแค่ขึ้นป้าย), นายพราน +3 (id `huntress`, ยิงตอนกลางคืนได้ครั้งเดียวทั้งเกม `huntressUsed` บอดีการ์ดกันได้ ยิงแล้ว `nightActionOf` กลายเป็น `dream`) บทบาทพิเศษมีได้ใบละ 1 จอมเวทกับนายพราน (huntress) เพิ่ม 2026-11-26 จากคลิปรายการ "คืนหอนหลอนหมาป่า" ที่ผู้ใช้ส่งมา (คลิปมี "ผู้จำแลง" ด้วย ยังไม่ได้ทำ) ผู้ใช้ขอเปลี่ยนชื่อ (2026-11-26): หมอ → บอดีการ์ด, พรานหญิง → นายพราน, นายพรานเดิม → นักล่า และคนถูกใบ้ยังโหวตได้ id ในโค้ดคงเดิมเพื่อให้ห้องเก่าใช้ได้
- **แต้มสมดุล (ตามที่ผู้ใช้ขอ):** บวก = ช่วยชาวบ้าน ลบ = ช่วยหมาป่า รวมใกล้ 0 = สมดุล **ไม่บังคับ** แค่แสดงเป็นแถบ (`Balance`, ±2 = สมดุล) ทั้งในตั้งค่าและในเกม (`deck` panel)
- **ชุดแนะนำ (`presetDeck(n)`):** ตารางเขียนเองสำหรับ 5–16 คน แต้มรวมไม่เกิน ±3 (เทสต์ตรวจ) host เลือก "ชุดแนะนำ" (ไม่ใส่ `options.deck` เปลี่ยนตามจำนวนคนเอง) หรือ "จัดเอง" (`deck: RoleCounts` เริ่มจากชุดแนะนำแล้วกด +/−) `optionsSchema` บังคับหมาป่าอย่างน้อย 1 และจำนวนไม่เกิน `max` ของบทบาท
- **ไพ่ไม่ตรงจำนวนคนก็เล่นได้ (`dealtDeck`):** ขาด = เติมชาวบ้าน, เกิน = สุ่มคัดออกตอนแจก (หมาป่าเหลืออย่างน้อย 1), หมาป่าเกิน `maxWolvesFor(n)` (= ceil(n/2) − 1) = ตัวที่เกินเป็นชาวบ้าน ไม่งั้นหมาป่าชนะตั้งแต่เริ่ม ตั้งค่าแสดงคำเตือนทั้ง 3 กรณี `state.deck` = ไพ่ที่แจกจริง เป็นข้อมูลสาธารณะ (ทุกคนรู้ว่ามีบทบาทอะไรในเกม แต่ไม่รู้ว่าใครเป็นอะไร)
- **แพลตฟอร์ม:** `GameSettingsProps.playerCount` (ล็อบบี้ส่งจำนวนผู้เล่นไม่รวมผู้ดำเนินเกม) และ `GameSettingsProps.players` (`{ id, name, bot, host }` ไว้เลือกผู้ดำเนินเกม) ให้ตั้งค่าแสดงชุดแนะนำและแต้มตามจำนวนคนจริง และ `CardBack` อ่านสีจาก CSS variable `--card-back` / `--card-back-ink` (ไม่ตั้ง = ม่วงครามเดิม) เกมตั้งสีหลังไพ่ของตัวเองที่ wrapper ได้
- **ลำดับ (2026-11-26 เริ่มกลางวันก่อน ตามที่ผู้ใช้ขอ จะได้คุยกันก่อน):** `day` 1 (ถกเถียง `dayMs` ค่าเริ่มต้น 3 นาที host/ผู้ดำเนินเกม `START_VOTE` ได้) → `voting` → `defense` → `trial` → [`hunter`] → `night` 1 → (`witch` ถ้าแม่มดยังมีชีวิตและมียา, view แสดงเป็น `night`) → [`hunter`] → `day` 2 … → `over` วันที่ n ตามด้วยคืนที่ n เลขวันเพิ่มตอนเช้าใน `dawn` (กามเทพยังผูกคู่ใน "คืนแรก" = `day === 1`)
- **โหวต 2 ขั้นแบบรายการในคลิป (2026-11-26 ตามที่ผู้ใช้ขอ):**
  - `voting` = เสนอชื่อขึ้นแท่น: ลับ ห้ามเลือกตัวเอง `VOTE { target: null }` = งดออกเสียง **งดหรือไม่โหวตนับเป็นฝ่าย "ไม่เสนอใคร"** คะแนนสูงสุดต้องมากกว่าฝ่ายนั้นถึงจะขึ้นแท่น (A 1 เสียง งด 3 = ไม่มีใครขึ้น, เท่ากัน = ไม่ขึ้น) สูงสุดเสมอหลายคน = โหวตใหม่ครั้งเดียวเฉพาะคนที่เสมอ เสมออีก = ไม่มีใครขึ้น ไม่มีใครขึ้นแท่น = เข้ากลางคืนเลย (`nominated` target `null`)
  - `defense` = คนบนแท่นแก้ตัว `DEFENSE_MS` 45 วิ host/ผู้ดำเนินเกมกด `START_VOTE` ข้ามได้
  - `trial` = โหวตยืนยัน `TRIAL { kill }` (คนบนแท่นโหวตไม่ได้) ประหารเมื่อเสียง "ประหาร" **เกินครึ่งของคนที่โหวตได้** (ไม่โหวต = ไม่ประหาร) `TRIAL_MS` 45 วิ ไม่ผ่าน = `spared` เข้ากลางคืน บัตรลับจนปิด แล้วเปิดใน `lastTrial` ทุกปุ่มโหวตมีขั้นยืนยันอีกครั้ง
  - เจ้าชาย/ตัวตลกทำงานตอนโหวตยืนยันผ่าน (`execute`)
- **กลางคืนทุกคนต้องกด (`NIGHT { target }`):** บทบาทที่ไม่มีพลัง (`night: 'dream'`) เลือก "คนที่สงสัย" ซึ่งไม่มีผล ทุกคนจึงก้มดูจอเท่ากัน ไม่มีใครดูออกว่าใครมีพลัง คืนจบเมื่อทุกคนที่ยังมีชีวิตกดครบหรือหมดเวลา (`nightMs` ค่าเริ่มต้น 60 วิ) กดแล้วเปลี่ยนไม่ได้ กามเทพคืนแรกใช้ `CUPID { a, b }` แทน
  - หมาป่าเห็นว่าเพื่อนในฝูงกดใคร (`you.pack`) **ฝูงต้องเลือกตรงกัน (2026-11-27 ตามที่ผู้ใช้ขอ):** หมาป่าที่กดแล้วเปลี่ยนเป้าได้ (`prompt.canChange`, `packAgrees`) จนกว่าทุกตัวที่กัดได้จะเลือกคนเดียวกัน (ข้ามพร้อมกันก็นับ) คืนจบเมื่อทุกคนกดครบ**และ**ฝูงตรงกัน ถ้าหมดเวลาแล้วยังไม่ตรง เหยื่อ = ได้เสียงหมาป่ามากสุด เสมอ = คนที่อยู่ก่อนใน `players` (ไม่สุ่ม เพราะ `onDeadline` ไม่มี rng) คืนที่ลูกหมาป่าตาย (กัด 2 คน) ไม่ต้องตรงกัน บอทหมาป่าตามเป้าของตัวแรกในฝูงที่กดแล้ว
  - ผู้หยั่งรู้เห็นผลทันทีตอนกด (`inspections` เห็นเฉพาะตัวเอง) แม่มดเห็นเหยื่อในช่วง `witch` (`WITCH_MS` 30 วิ) นายพรานยิงใน `hunter` (`HUNTER_MS` 30 วิ ไม่ยิง = `target: null`)
  - เช้ามา `dawn` บอกแค่ว่าใครตาย (`GameEvent` `dawn`, สาเหตุเป็น `night` ไม่แยกหมาป่า/ยาพิษ/นายพราน) ถูกใบ้ (`silenced`) ขึ้นแท่น (`nominated`) ประหาร (`lynch` มี `yes`/`total`) รอด (`spared`) ตรอมใจ ยิง และเจ้าชายเปิดตัวเป็น event แยก (`events` = บันทึกหมู่บ้านสาธารณะ ข่าวล่าสุด = event ของวันที่ `view.day`)
- **ตัดสินผล:** หลังมีคนตาย นายพรานยิงก่อน (`afterDeaths`) แล้วตรวจ `winnerOf`: หมาป่าหมด = ชาวบ้านชนะ, หมาป่า ≥ คนที่เหลือ (คนทรยศนับเป็นคนที่เหลือ) = หมาป่าชนะ ตัวตลกถูกประหาร = ชนะคนเดียวทันที ผู้ชนะ = ทุกคนในฝ่ายนั้นรวมคนที่ตายแล้ว ได้คนละ 1 แต้ม (`result.points`) แมตช์หลายเกมเหมือน spyfall (`rounds`, `isMatchOver`, `NEXT_ROUND` แจกใหม่เก็บคะแนน)
- **playerView:** เห็นบทบาทตัวเอง, หมาป่าเห็นหมาป่า, คนทรยศเห็นหมาป่า, เจ้าชายที่เปิดตัว, จบเกมเห็นทั้งหมด **ไม่เปิดบทบาทคนตายจนจบเกม (2026-11-20 ตามที่ผู้ใช้ขอ ตัดตัวเลือก `revealOnDeath` ทิ้ง)** คนที่ตายแล้วก็ไม่เห็นบทบาทคนอื่น (หน้าจอเตือนห้ามพูด/บอกใบ้ `ghost`) ไพ่คนตายตอนเช้าเป็น 🪦 + ชื่อ คู่รักเห็นเฉพาะคู่รักและกามเทพ ไม่มี `acts`/`victim`/`roles` ใน view ของผู้เล่น (`leak.test.ts`)
- **ผู้ดำเนินเกม (2026-11-20, option `moderator?: playerId`):** ตั้งค่า "ผู้ดำเนินเกม: ไม่มี / มี" (ค่าเริ่มต้นไม่มี = ระบบเล่าเรื่องเอง ทุกคนรวม host เล่น) เลือก "มี" แล้ว host เลือกว่าใครเป็น (เริ่มที่ host, บอทเลือกไม่ได้, `moderator-pick`) คนนั้นไม่ได้ไพ่ ไม่โหวต view เป็น `moderator` เห็นทุกบทบาท สิ่งที่ทุกคนกดคืนนี้ เหยื่อ คู่รัก และยา เฉพาะในห้องควบคุม (ซ่อนไว้ก่อน กด "เปิดดูทุกบทบาท") รายชื่อผู้เล่นและไพ่คนตายไม่โชว์บทบาทให้ผู้ดำเนินเกม เผื่อจอมีคนอื่นเห็น `START_VOTE`/`NEXT_ROUND` ทำได้ทั้ง host และผู้ดำเนินเกม (`canControl`) **ผู้ใช้จะมาวางแผนโหมดนี้ใหม่ (2026-11-26) ยังไม่ต้องแก้เพิ่ม**
- **ผู้เล่นออก:** นับเป็นตาย (`left`, ไม่ทำให้นายพรานยิงหรือคู่รักตายตาม) แล้วตรวจผลและเดินเกมต่อ (คืนไม่ต้องรอคนนั้น โหวตตัดบัตรทิ้ง ถ้าเป็นนายพรานที่กำลังเล็ง = ข้าม)
- **หน้าจอ:** **ทั้งหน้าเปลี่ยนตามเวลาในเกม (2026-11-20, ผู้ใช้บอกว่าดูแค่จอแล้วสับสนว่ากลางคืนหรือกลางวัน):** `client/sky-theme.ts` (`useSkyTheme(skyFor(phase))`) ตั้ง CSS variable สีทั้งชุดที่ `<html>` (Tailwind ใช้ `@theme inline` สีทุกส่วนรวมหัวห้องจึงเปลี่ยน) และภาพพื้นหลังที่ `<body>` (`background-attachment: fixed`): กลางคืน = ฟ้ามืดมีพระจันทร์และดาว, กลางวัน = ฟ้าสว่างมีพระอาทิตย์, นายพรานเล็ง = โพล้เพล้ ไม่ขึ้นกับโหมดมืดของเครื่อง ถอดออกหมดเมื่อ unmount (กลับล็อบบี้) และ `data-werewolf-sky` บอกสถานะ สีหลักส้มอำพัน หลังไพ่น้ำเงินกลางคืน หัวจอเป็นท้องฟ้า (`Sky`) ที่ค่อย ๆ เปลี่ยนตามช่วง (กลางคืนมีดาวกับพระจันทร์ กลางวันพระอาทิตย์ขึ้น ช่วงนายพราน/จบเกมเป็นสีโพล้เพล้) ไพ่บทบาทใช้ `HoldToReveal` เหมือน spyfall (หน้าไพ่: emoji, ชื่อ, ฝ่าย, วิธีเล่น, ฝูง/คู่รัก) เช้ามาพลิกไพ่คนที่ตาย (`DeathCards`) ผลโหวตพลิกบัตรทีละใบ (มีแถว "ไม่เสนอใคร" `vote-nobody`) คนบนแท่นยืนบนแท่นไม้ (`OnStand`) จบเกมพลิกไพ่ทุกคนทีละใบแล้วประทับผู้ชนะ ทุกอนิเมชันเคารพ `prefers-reduced-motion` ไม่มีเสียง (ตามบทเรียนจาก spyfall)
- **ประกาศเหตุการณ์สำคัญ (2026-11-26, `client/announcer.tsx`):** ตามที่ผู้ใช้ขอให้มีอนิเมชันเวลามีคนตาย/ถูกโหวตออก `Announcer` ดู view สองครั้งติดกัน (event ใหม่ + การเปลี่ยนเข้ากลางคืน) แล้วขึ้นจอเต็มทีละอัน 2.8 วิ: เข้ากลางคืน (พระจันทร์ + ดาว), ตายตอนกลางคืน (รอยกรงเล็บ เหมือนกันทุกสาเหตุ ไม่เปิดเผยเกิน view), ไม่มีใครตาย, ถูกใบ้, ขึ้นแท่น, ไม่มีใครขึ้นแท่น, ประหาร, รอด, เจ้าชาย, นายพรานยิง, ตรอมใจ `announcementsFor` บริสุทธิ์ มีเทสต์ view แรกหลังเปิดหน้า/เกมใหม่ไม่เล่นย้อนหลัง overlay เป็น `pointer-events: none` (ไม่บังการกด e2e จึงไม่สะดุด) วาดผ่าน `createPortal` ไป body (werewolf จึงมี `react-dom` เป็น peer dependency เหมือน boss) อนิเมชันใช้ Web Animations API reduced motion = ไม่ขยับ แสดง 2 วิ `data-testid="announcement"` (`data-kind`)
- testid หลัก: `role-card` (`data-role`), `defense-panel`, `trial-panel`, `on-stand`, `trial-ballots`, `silenced`, `vote-nobody`, `announcement`, `night-panel`, `night-done`, `seer-result`, `pack-status`, `witch-panel`, `hunter-panel`, `news`, `death-card`, `vote-panel`, `vote-results`, `player-row` (`data-alive`), `ghost`, `moderator-panel`, `data-sky`, `reveal`, `reveal-card`, `reveal-winner` (`data-winner`), `scoreboard`, ตั้งค่า `deck-editor`/`deck-mode`/`balance`/`moderator-mode`/`moderator-pick`
- เทสต์: `rules.test.ts` (เริ่มกลางวัน, ทุกบทบาท, เสียงงดชนะ/เสมอ, แก้ตัว, โหวตยืนยันเกินครึ่ง, ผลชนะ, ผู้เล่นออก รวมคนบนแท่น, ผู้ดำเนินเกม) fixture `skipDay`/`lynch`/`trialAll`, `client/announcer.test.ts`, `leak.test.ts`, `roles.test.ts` (ชุดแนะนำทุกขนาด + `dealtDeck`), `bot.test.ts` (บอทเล่นกันเองจนจบ 5–16 คน ขนาดละ 6 เกม ไม่มี action ที่ validate ไม่ผ่าน) e2e `werewolf.spec.ts` 5 คน (ชุดแนะนำ: หมาป่า ผู้หยั่งรู้ ผู้ต้องสาป ชาวบ้าน 2: วันแรกงดหมด → คืนแรก → เสนอชื่อหมาป่า → host ข้ามแก้ตัว → ยืนยันประหาร) ใช้ `test.slow()` เพราะ 5 context + รีเฟรช
- บอท: กลางคืนกดเป้าสุ่มจาก `prompt.targets` (จอมเวท/นายพรานก็สุ่ม) กามเทพผูกคู่สุ่ม แม่มดชุบ 50% พิษ 20% นายพรานยิงสุ่ม เสนอชื่อสุ่ม (งด 25%) โหวตยืนยันประหาร 60% ไม่เป็น host
- ยังไม่ได้ทดสอบกับคนจริงหลายคน ค่าแต้มและชุดแนะนำอาจต้องปรับหลังลองเล่น

### Deploy

- ขั้นตอนทั้งหมดอยู่ใน `docs/deploy.md`: Vercel โปรเจกต์เดียว Root Directory `apps/web` (`apps/web/vercel.json`) + Upstash Redis จาก Vercel Marketplace (ใส่ `KV_REST_API_URL` และ `KV_REST_API_TOKEN` ให้เอง)
- ใช้ Vercel CLI ได้ด้วย `npx vercel …` (ลิงก์ไว้ที่ `apps/web` ด้วย `vercel link --project bat-on-board`) บน Windows ถ้า PowerShell บล็อก `npx.ps1` ให้ใช้ `npx.cmd` แทน
- แผนฟรีของ Upstash จำกัดจำนวนคำสั่งต่อเดือน poll หนึ่งครั้งใช้ราว 1–2 คำสั่ง ถ้าเล่นเยอะจนใกล้โควตาให้เพิ่ม `NEXT_PUBLIC_POLL_MS`

---

## Roadmap

### เฟส 1 — MVP (ทำตามลำดับ)

- [x] ตั้ง monorepo (pnpm workspaces, TypeScript, Vitest, ESLint/Prettier)
- [x] `packages/engine`: `GameDefinition`, `Rng`, game runner, registry
- [x] `packages/games/spyfall/rules` + unit test ทั้งหมดข้างบน
- [x] `packages/games/spyfall/data`: ชุดสถานที่และบทบาทที่เขียนเอง อย่างน้อย 20 สถานที่
- [x] Game server: ห้อง, token, action pipeline, playerView, timer, reconnect (ย้ายจาก `apps/server` ไป `packages/rooms` + API ของ Next.js แล้ว)
- [x] `apps/web`: หน้าแรก, สร้าง/เข้าห้อง, ล็อบบี้, หน้าเล่น, หน้า reveal
- [x] Playwright e2e 4 ผู้เล่น
- [x] Deploy (Vercel + Upstash) — https://batonboard.vercel.app (โปรเจกต์ `bat-on-board` ผูกกับ GitHub: push ไป `main` = deploy production อัตโนมัติ)

### เฟส 2 — ขัดเกลา

~~ระบบคะแนนหลายรอบ~~ (ทำแล้ว 2026-10-21), ~~ชุดสถานที่ที่ผู้เล่นสร้างเอง~~ (ทำแล้ว 2026-10-19), สลับภาษาไทย/อังกฤษ, เสียงและการสั่นบนมือถือ (ทำแล้วใน I'm Big Deal, spyfall ลองแล้วเอาออก รอเสียงที่เข้ากับธีม)

### เฟส 3 — แพลตฟอร์ม

เกมที่สอง (เพื่อพิสูจน์ว่า `GameDefinition` ใช้ได้จริง — กำลังทำ "I'm Big Deal" ดู `docs/boss-plan.md`), บัญชีผู้ใช้, ประวัติการเล่น, PostgreSQL

---

## วิธีทำงานใน repo นี้

- เริ่มงานใหม่: อ่านไฟล์นี้ แล้วเลือกข้อถัดไปที่ยังไม่ติ๊กใน Roadmap
- ทำทีละข้อ จบแต่ละข้อด้วยเทสต์ที่ผ่าน แล้วติ๊ก `[x]` ในไฟล์นี้
- ถ้างานไหนต้องละเมิด "กฎสถาปัตยกรรม" ให้หยุดและถามก่อน
- ถ้ามีการตัดสินใจเชิงออกแบบใหม่ ให้บันทึกเพิ่มในไฟล์นี้
