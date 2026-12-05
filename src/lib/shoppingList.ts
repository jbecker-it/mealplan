import { db } from "./db";
import { PLAN_KEY } from "./plan";

// Gemeinsame Schlüssel der Einkaufsliste. Abhak-Status und einmalige
// Alternativen gehören zum Template (A/B), nicht zur Kalenderwoche.
export const listKey = (tpl: string) => `${PLAN_KEY}-${tpl}`;

/**
 * Zutaten der Einkaufsliste eines Templates mit dem „wirksamen“ REWE-Produkt:
 * einmalige Alternative (list_override) vor fester Zuordnung.
 */
export function listIngredients(template: string): Array<{
  id: number;
  name: string;
  productId: string | null;
  productTitle: string | null;
}> {
  return db
    .prepare(
      `SELECT DISTINCT i.id, i.name,
              rp.product_id AS productId, rp.title AS productTitle
       FROM plan_meal pm
       JOIN recipe_ingredient ri ON ri.recipe_id = pm.recipe_id
       JOIN ingredient i ON i.id = ri.ingredient_id
       LEFT JOIN list_override lo ON lo.week_key = ? AND lo.ingredient_id = i.id
       LEFT JOIN rewe_product rp ON rp.product_id = COALESCE(lo.product_id, i.rewe_product_id)
       WHERE pm.week_key = ? AND pm.template_id = ?`
    )
    .all(listKey(template), PLAN_KEY, template) as Array<{
    id: number;
    name: string;
    productId: string | null;
    productTitle: string | null;
  }>;
}
