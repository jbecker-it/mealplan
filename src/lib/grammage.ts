// Packungsgrößen-Helfer (rein rechnerisch, ohne DB → auch im Browser nutzbar).

/** "500g (1 kg = 3,38 €)" → 500, "1L" → 1000, "250 ml" → 250. */
export function grammageToGrams(g: string | null | undefined): number | null {
  if (!g) return null;
  const m = g.match(/(\d+(?:[.,]\d+)?)\s*(mg|g|kg|ml|l)\b/i);
  if (!m) return null;
  const val = parseFloat(m[1].replace(",", "."));
  if (!isFinite(val) || val <= 0) return null;
  switch (m[2].toLowerCase()) {
    case "mg":
      return val / 1000;
    case "kg":
      return val * 1000;
    case "l":
      return val * 1000;
    default:
      return val; // g und ml ≈ g
  }
}

/** Ganze Packungen für den Bedarf in g/ml (null = Packungsgröße unbekannt). */
export function packsFor(neededG: number, grammage: string | null | undefined): number | null {
  const packG = grammageToGrams(grammage);
  if (!packG || neededG <= 0) return null;
  return Math.max(1, Math.ceil(neededG / packG - 1e-9));
}
