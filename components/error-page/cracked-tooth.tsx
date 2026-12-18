import { TOOTH_PATH } from "@/components/not-found/tooth-path";

/*
  The error figure: the 404's tooth, back in its socket but cracked, with
  three short "ouch" marks. Decorative; the words beside it carry the meaning.
*/
export function CrackedTooth() {
  return (
    <div className="nf-cracked" aria-hidden="true">
      <svg viewBox="0 0 100 120" focusable="false">
        <path className="nf-cracked-tooth" d={TOOTH_PATH} />
        <path className="nf-cracked-line" d="M50 20 L44 35 L55 47 L46 60 L53 72" />
        <path className="nf-cracked-zing" d="M73 4 L77 -7 M85 11 L95 5 M90 24 L102 24" />
      </svg>
    </div>
  );
}
