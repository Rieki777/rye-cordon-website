/*
 * A clearing between the cards on a phone: a stretch where the painted land
 * shows through, open to plant and build on. On wider screens there's land
 * beside the cards already, so the clearing folds away there.
 */

export default function Clearing() {
  return (
    <div className="lg-clearing" aria-hidden="true">
      <p className="ex-plant-hint">
        <i />
        tap the ground to plant
      </p>
    </div>
  );
}
