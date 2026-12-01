import type { SVGAttributes } from 'react';

export interface PixelIconProps extends SVGAttributes<SVGSVGElement> {
  /** แต่ละแถวเป็นสตริง `#` = ช่องทึบ */
  rows: readonly string[];
}

/**
 * วาด pixel art เป็น SVG สี currentColor
 * ช่องชิดกัน ไม่เว้นเส้นตาราง เพราะเส้นที่บางกว่า 1 พิกเซลจอจะหนาบางไม่เท่ากันหรือหายไปบางเส้น (เจอบน iPhone)
 */
export function PixelIcon({ rows, ...props }: PixelIconProps) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  return (
    <svg
      viewBox={`0 0 ${width} ${rows.length}`}
      fill="currentColor"
      shapeRendering="crispEdges"
      aria-hidden
      {...props}
    >
      {rows.flatMap((row, y) =>
        [...row].map((c, x) =>
          c === '#' ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} /> : null,
        ),
      )}
    </svg>
  );
}
