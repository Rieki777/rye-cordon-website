/*
 * The multiplayer.earth mark: a glass and crystal seed of life with Earth at
 * the top, opening into a tall arch. Through the arch, a regenerative mountain
 * lake village with pines, apple and hazel, and people walking in hand in hand.
 * A painting, cut round.
 */

export default function BrandMark({ tagline = true }: { tagline?: boolean }) {
  return (
    <span className="brand">
      <img
        className="brand-mark"
        src="/images/brand/mark-96.webp?v=lake"
        srcSet="/images/brand/mark-96.webp?v=lake 1x, /images/brand/mark-192.webp?v=lake 2x"
        width="46"
        height="46"
        alt=""
        decoding="async"
      />
      <span className="brand-words">
        <span className="brand-name">
          multiplayer<em>.earth</em>
        </span>
        {tagline && <span className="brand-tag">earth is a multiplayer game</span>}
      </span>
    </span>
  );
}
