import { describe, expect, it } from "vitest";
import { supportContactSchema, termsAcceptanceSchema } from "../../shared/launchPolicy";

describe("Launch policy", () => {
  it("accepts explicit consent only", () => {
    for (const value of [undefined, null, false, 1, "true"]) expect(termsAcceptanceSchema.safeParse(value).success).toBe(false);
    expect(termsAcceptanceSchema.safeParse(true).success).toBe(true);
  });
  it("accepts only configured contact destinations", () => {
    for (const link of ["", "https://wa.me/218911234567", "https://t.me/gita_support", "mailto:support@example.org"]) expect(supportContactSchema.safeParse(link).success).toBe(true);
    for (const link of ["javascript:alert(1)", "http://wa.me/218911234567", "https://wa.me.evil.com/218911234567", "https://evil.com", "https://user:pass@t.me/gita_support", "https://t.me/gita_support?next=evil", "mailto:a@b.org?body=spam", "https://wa.me/000"]) expect(supportContactSchema.safeParse(link).success).toBe(false);
  });
});
