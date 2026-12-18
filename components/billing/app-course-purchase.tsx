"use client";

import { useState } from "react";
import { startCheckout } from "@/lib/billing/start-checkout";
import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  APP_COURSE_TIERS,
  MAX_APP_COURSE_QTY,
  appCourseTotalCents,
  appCourseUnitCents,
  clampAppCourseQty,
  formatPrice,
  formatWholePrice,
} from "@/lib/billing/catalog";

/*
  Quantity picker for course-application credits. Shows the volume tier table,
  highlights the tier the chosen quantity lands in, and previews the unit price
  and total. The price shown here is cosmetic; the webhook recomputes the total
  from the same catalog tiers server-side.
*/
export function AppCoursePurchase() {
  const [qty, setQty] = useState(1);
  const clamped = clampAppCourseQty(qty);
  const unit = appCourseUnitCents(clamped);
  const total = appCourseTotalCents(clamped);
  const activeTier = APP_COURSE_TIERS.reduce(
    (acc, tier) => (clamped >= tier.minQty ? tier : acc),
    APP_COURSE_TIERS[0],
  );

  return (
    <section className="panel" aria-labelledby="app-course-heading">
      <h2 className="panel-heading" id="app-course-heading" style={{ marginBottom: 4 }}>
        Course applications
      </h2>
      <p className="field-hint">
        Standard review · ~10 business days · the more courses you buy, the lower the per-course price
      </p>

      <ul className="tier-list">
        {APP_COURSE_TIERS.map((tier) => (
          <li key={tier.minQty} className={tier.minQty === activeTier.minQty ? "tier-row active" : "tier-row"}>
            <span>{tier.label}</span>
            <span className="mono">{formatWholePrice(tier.unitCents)} per course</span>
          </li>
        ))}
      </ul>

      <form action={startCheckout} className="checkout-row">
        <input type="hidden" name="skuId" value="app_course" />
        <Field>
          <FieldLabel htmlFor="app-course-quantity">Number of courses</FieldLabel>
          <Input
            id="app-course-quantity"
            type="number"
            name="quantity"
            min={1}
            max={MAX_APP_COURSE_QTY}
            value={qty}
            onChange={(e) => setQty(Number(e.target.value))}
            onBlur={() => setQty(clamped)}
            style={{ width: 112 }}
          />
        </Field>
        <div>
          <p className="field-hint">{formatPrice(unit)} per course</p>
          <p className="price-amount">{formatPrice(total)}</p>
        </div>
        <Button type="submit" className="ml-auto max-[720px]:ml-0 max-[720px]:w-full">
          Continue to checkout
        </Button>
      </form>
    </section>
  );
}
