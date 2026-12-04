/**
 * The specimen mark: one closed path, four anchors. Used as the site mark (small) and as the
 * hero specimen that the trace line runs across. Coordinates are in a 200 x 200 box.
 */
export const MARK_PATH =
  "M100 22 C146 22 178 56 178 100 C178 146 144 178 100 178 C100 134 66 100 22 100 C22 56 56 22 100 22 Z";
export const MARK_HOLE = { cx: 112, cy: 88, r: 22 };

/** Anchor points and their bézier handles, matching MARK_PATH. */
export const MARK_ANCHORS: { x: number; y: number; h: [number, number][] }[] = [
  { x: 100, y: 22, h: [[56, 22], [146, 22]] },
  { x: 178, y: 100, h: [[178, 56], [178, 146]] },
  { x: 100, y: 178, h: [[144, 178], [100, 134]] },
  { x: 22, y: 100, h: [[66, 100], [22, 56]] },
];

export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 200 200" className={className} aria-hidden="true">
      <path d={MARK_PATH} fill="currentColor" fillRule="evenodd" />
      <circle cx={MARK_HOLE.cx} cy={MARK_HOLE.cy} r={MARK_HOLE.r} fill="var(--anchor)" />
    </svg>
  );
}
