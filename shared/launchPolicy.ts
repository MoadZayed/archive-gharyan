import { z } from "zod";

export const TERMS_VERSION = "2026-12-11";
export const termsAcceptanceSchema = z.literal(true, { error: "يلزم قبول شروط الاستخدام" });
export const supportContactSchema = z.string().trim().max(500).refine(value => {
  if (!value) return true;
  if (/^mailto:[A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,}$/i.test(value)) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port && !url.search && !url.hash &&
      ((url.hostname === "wa.me" && /^\/[1-9]\d{6,14}$/.test(url.pathname)) ||
       (url.hostname === "t.me" && /^\/[A-Za-z][A-Za-z0-9_]{4,31}$/.test(url.pathname)));
  } catch { return false; }
}, "استخدم رابط wa.me برقم دولي أو t.me باسم المستخدم أو mailto ببريد صحيح");
