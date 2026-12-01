/**
 * สีไหลด้วย WebGL เขียนเองทั้งหมด ไม่มี library (ไม่กี่ KB) มือถือจึงใช้ได้
 * ก้อนสีลอยไปมาบนพื้นที่บิดเป็นคลื่น หมุนวนรอบเมาส์/นิ้ว และไหลเร็วขึ้นตามการเลื่อนหน้า
 */
const MAX_FPS = 30;
/** วาดเล็กแล้วขยาย ภาพฟุ้งอยู่แล้วจึงดูเหมือนเดิม */
const RESOLUTION_SCALE = 0.25;
const SPEED = 0.55;
/** การหมุนตามเมาส์/นิ้ว: แรงสูงสุด และแรงที่เพิ่มต่อระยะที่ขยับ (มากไปแล้วผู้ใช้บอกว่าไวเกิน) */
const SWIRL_MAX = 0.7;
const SWIRL_GAIN = 0.25;
/** ไหลเร็วขึ้นตอนเลื่อนหน้าได้ไม่เกินกี่เท่าของความเร็วปกติ (บวกเพิ่ม) */
const SCROLL_BOOST_MAX = 1.2;
const SCROLL_BOOST_GAIN = 0.004;
/** เวลาให้หน้าโหลดนิ่งก่อนเริ่มวัดความลื่น แล้ววัดเป็นช่วง ช้าติดกันครบจำนวนช่วง = หยุดเป็นภาพนิ่ง */
const WARMUP_MS = 2_500;
const SAMPLE_MS = 1_500;
const SLOW_FRAME_MS = 28;
const SLOW_SAMPLES = 2;

const PALETTE = {
  light: { base: '#d9f1e6', colors: ['#ffb199', '#ffdd80', '#a9b8ff'] },
  // เข้มกว่าวงสีนิ่ง เพราะสีเลื่อนไปอยู่หลังตัวหนังสือที่ไม่มีแผ่นรองได้
  // ใช้เขียวแทนเหลือง เพราะเหลืองเข้มออกมาเป็นสีมะกอกขุ่น
  dark: { base: '#15242a', colors: ['#6e3a30', '#2a5a50', '#37437f'] },
};

const VERTEX = `
attribute vec2 a;
void main() { gl_Position = vec4(a, 0.0, 1.0); }`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 res;
uniform float t;
uniform vec3 pointer; // xy = ตำแหน่ง, z = แรงหมุน
uniform vec3 base;
uniform vec3 c1;
uniform vec3 c2;
uniform vec3 c3;

float blob(vec2 p, vec2 center, float tightness) {
  vec2 d = p - center;
  return exp(-dot(d, d) * tightness);
}

void main() {
  float side = min(res.x, res.y);
  vec2 edge = res / side; // ขอบจอในพิกัดของ p ก้อนสีจึงไปทั่วจอทั้งแนวตั้งและแนวนอน
  vec2 p = (gl_FragCoord.xy * 2.0 - res) / side;

  vec2 d = p - pointer.xy;
  float turn = pointer.z * exp(-dot(d, d) * 2.2);
  float s = sin(turn);
  float c = cos(turn);
  p = pointer.xy + mat2(c, -s, s, c) * d;

  p.x += 0.34 * sin(1.7 * p.y + t * 1.1);
  p.y += 0.30 * cos(1.5 * p.x - t * 0.9);
  p.x += 0.16 * sin(3.1 * p.y - t * 1.3 + 1.0);
  p.y += 0.14 * cos(2.9 * p.x + t * 1.2 + 2.0);

  float w1 = blob(p, edge * vec2(0.75 * cos(t * 0.62), 0.70 * sin(t * 0.47 + 0.8)), 1.7);
  float w2 = blob(p, edge * vec2(0.70 * sin(t * 0.53 + 2.1), 0.75 * cos(t * 0.58 + 0.4)), 2.1);
  float w3 = blob(p, edge * vec2(0.80 * cos(t * 0.49 + 3.6), 0.70 * cos(t * 0.66 + 2.4)), 1.6);
  w1 += 0.8 * blob(p, edge * vec2(0.85 * sin(t * 0.41 + 4.4), 0.80 * sin(t * 0.55 + 3.5)), 3.0);
  w3 += 0.8 * blob(p, edge * vec2(0.80 * sin(t * 0.60 + 0.9), 0.85 * cos(t * 0.43 + 5.2)), 3.0);

  // ขอบก้อนสีชัดพอให้เห็นว่าไหล (แบบโคมลาวา) ถ้าผสมสีเฉลี่ยกันหมดจะจืดจนดูเหมือนภาพนิ่ง
  vec3 color = mix(base, c3, smoothstep(0.30, 0.62, w3));
  color = mix(color, c2, smoothstep(0.32, 0.64, w2));
  color = mix(color, c1, smoothstep(0.32, 0.62, w1));
  gl_FragColor = vec4(color, 1.0);
}`;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function createProgram(gl: WebGLRenderingContext): WebGLProgram | null {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) === true ? program : null;
}

export interface FlowOptions {
  dark: boolean;
  /** วาดเฟรมแรกแล้ว */
  onReady(): void;
  /** วาดต่อไม่ได้แล้ว (GPU หลุด) — กลับไปใช้วงสีนิ่ง */
  onLost(): void;
}

/**
 * เริ่มวาดใน host คืนฟังก์ชันหยุด หรือ null ถ้าเครื่องไม่มี WebGL ที่ใช้ GPU จริง
 * เครื่องที่วาดไม่ทัน (รวมโหมดประหยัดแบตที่ลดเฟรมเรต) จะหยุดเป็นภาพนิ่งของเฟรมสุดท้าย (`data-flow="frozen"`)
 */
export function startFlow(host: HTMLElement, options: FlowOptions): (() => void) | null {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  const gl = canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    // ตัวจำลองที่วาดด้วย CPU จะทำให้หน้าเว็บหน่วง จึงไม่เอา
    failIfMajorPerformanceCaveat: true,
    powerPreference: 'low-power',
  });
  const program = gl && createProgram(gl);
  if (!gl || !program) return null;

  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  // สามเหลี่ยมใบเดียวคลุมทั้งจอ
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, 'a');
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const palette = options.dark ? PALETTE.dark : PALETTE.light;
  gl.uniform3fv(uniform('base'), rgb(palette.base));
  palette.colors.forEach((color, i) => gl.uniform3fv(uniform(`c${i + 1}`), rgb(color)));
  const uRes = uniform('res');
  const uTime = uniform('t');
  const uPointer = uniform('pointer');

  // เริ่มที่จังหวะที่สีกระจายสวย ไม่ใช่ t = 0 ที่ก้อนสีกองกัน
  let time = 4;
  let pointerX = 0;
  let pointerY = 0;
  let targetX = 0;
  let targetY = 0;
  let swirl = 0;
  let swirlTarget = 0;
  let boost = 0;

  function draw() {
    if (!gl) return;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uTime, time);
    gl.uniform3f(uPointer, pointerX, pointerY, swirl);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function resize() {
    const width = Math.max(1, Math.round(host.clientWidth * RESOLUTION_SCALE));
    const height = Math.max(1, Math.round(host.clientHeight * RESOLUTION_SCALE));
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
    gl?.viewport(0, 0, width, height);
    // เปลี่ยนขนาดแล้ว canvas ว่าง ต้องวาดใหม่ทันทีแม้หยุดเป็นภาพนิ่งแล้ว
    draw();
  }

  function moveTo(x: number, y: number) {
    // พื้นหลังสูงกว่าจอ (--viewport-bleed) จึงต้องคิดตำแหน่งจากตัวมันเอง ไม่ใช่จากขนาดจอ
    const rect = host.getBoundingClientRect();
    const side = Math.min(rect.width, rect.height);
    const nextX = ((x - rect.left) * 2 - rect.width) / side;
    const nextY = (rect.height - (y - rect.top) * 2) / side;
    swirlTarget = Math.min(
      SWIRL_MAX,
      swirlTarget + Math.hypot(nextX - targetX, nextY - targetY) * SWIRL_GAIN,
    );
    targetX = nextX;
    targetY = nextY;
  }
  const onPointer = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') moveTo(e.clientX, e.clientY);
  };
  // นิ้วใช้ touch event เพราะ pointer event หยุดส่งเมื่อเบราว์เซอร์เริ่มเลื่อนหน้า
  const onTouch = (e: TouchEvent) => {
    const touch = e.touches[0];
    if (touch) moveTo(touch.clientX, touch.clientY);
  };
  let scrollY = window.scrollY;
  const onScroll = () => {
    boost = Math.min(
      SCROLL_BOOST_MAX,
      boost + Math.abs(window.scrollY - scrollY) * SCROLL_BOOST_GAIN,
    );
    scrollY = window.scrollY;
  };

  let frame = 0;
  let lastTick = 0;
  let lastDraw = 0;
  let sampleFrom = performance.now() + WARMUP_MS;
  let sampleTotal = 0;
  let sampleCount = 0;
  let slowSamples = 0;

  /** true = เครื่องวาดไม่ทันต่อเนื่อง */
  function isStruggling(now: number): boolean {
    const gap = now - lastTick;
    // ช่วงห่างยาว ๆ คือสลับแท็บกลับมา ไม่ใช่เครื่องช้า
    if (now < sampleFrom || gap > 250) return false;
    sampleTotal += gap;
    sampleCount++;
    if (sampleTotal < SAMPLE_MS) return false;
    slowSamples = sampleTotal / sampleCount > SLOW_FRAME_MS ? slowSamples + 1 : 0;
    sampleTotal = 0;
    sampleCount = 0;
    sampleFrom = now;
    return slowSamples >= SLOW_SAMPLES;
  }

  function tick(now: number) {
    if (isStruggling(now)) {
      host.dataset.flow = 'frozen';
      removeInput();
      return;
    }
    lastTick = now;
    frame = requestAnimationFrame(tick);
    // เผื่อ 2 ms ให้จอ 60 Hz วาดทุกสองเฟรมพอดี
    if (now - lastDraw < 1000 / MAX_FPS - 2) return;
    const dt = Math.min(0.1, (now - lastDraw) / 1000);
    lastDraw = now;
    const ease = 1 - Math.exp(-dt * 2.5);
    pointerX += (targetX - pointerX) * ease;
    pointerY += (targetY - pointerY) * ease;
    time += dt * SPEED * (1 + boost);
    // แรงหมุนค่อย ๆ ไล่ตามเป้าหมาย ไม่กระชากตอนเริ่มขยับเมาส์
    swirl += (swirlTarget - swirl) * ease;
    swirlTarget *= Math.exp(-dt * 0.9);
    boost *= Math.exp(-dt * 2);
    draw();
  }

  function removeInput() {
    window.removeEventListener('pointermove', onPointer);
    window.removeEventListener('touchstart', onTouch);
    window.removeEventListener('touchmove', onTouch);
    window.removeEventListener('scroll', onScroll);
  }

  function stop() {
    cancelAnimationFrame(frame);
    removeInput();
    observer.disconnect();
    canvas.removeEventListener('webglcontextlost', onContextLost);
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    canvas.remove();
    delete host.dataset.flow;
  }
  function onContextLost() {
    stop();
    options.onLost();
  }

  const observer = new ResizeObserver(resize);
  canvas.addEventListener('webglcontextlost', onContextLost);
  host.append(canvas);
  host.dataset.flow = 'running';
  resize();
  draw();
  observer.observe(host);
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('touchstart', onTouch, { passive: true });
  window.addEventListener('touchmove', onTouch, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  lastTick = lastDraw = performance.now();
  frame = requestAnimationFrame(tick);
  options.onReady();
  return stop;
}
