import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  BUTTON_TAP_SCALE,
  fadeVariants,
  getButtonTapProps,
  getStaggerDelay,
  MAX_STAGGER_ITEMS,
  MOTION_DURATION,
  MotionProvider,
  notificationVariants,
  PageTransition,
  pageVariants,
  scaleVariants,
  slideVariants,
  STAGGER_STEP_SEC,
} from "../motion";
import { formatArabicError } from "../utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";

describe("Unified Motion System & Accessibility Budget", () => {
  it("enforces durations strictly within 150ms–250ms (0.15s–0.25s)", () => {
    for (const [name, sec] of Object.entries(MOTION_DURATION)) {
      expect(sec, `duration.${name}`).toBeGreaterThanOrEqual(0.15);
      expect(sec, `duration.${name}`).toBeLessThanOrEqual(0.25);
    }
  });

  it("animates only transform (x, y, scale) and opacity across all variants", () => {
    const allowedKeys = new Set(["opacity", "x", "y", "scale", "transition"]);
    const allVariants = [
      fadeVariants,
      slideVariants,
      scaleVariants,
      pageVariants,
      notificationVariants,
    ];

    for (const variantGroup of allVariants) {
      for (const state of Object.values(variantGroup)) {
        if (typeof state === "object" && state !== null) {
          for (const prop of Object.keys(state)) {
            expect(
              allowedKeys.has(prop),
              `Disallowed animated CSS property "${prop}"`
            ).toBe(true);
          }
        }
      }
    }
  });

  it("caps stagger strictly at 8 items and returns 0 when prefers-reduced-motion is active", () => {
    expect(MAX_STAGGER_ITEMS).toBe(8);
    expect(getStaggerDelay(0, false)).toBe(0);
    expect(getStaggerDelay(1, false)).toBeCloseTo(STAGGER_STEP_SEC);
    expect(getStaggerDelay(7, false)).toBeCloseTo(7 * STAGGER_STEP_SEC);
    expect(getStaggerDelay(8, false)).toBe(0);
    expect(getStaggerDelay(25, false)).toBe(0);
    expect(getStaggerDelay(3, true)).toBe(0);
  });

  it("disables button tap transform when prefers-reduced-motion is active", () => {
    expect(getButtonTapProps(true)).toEqual({});
    const activeProps = getButtonTapProps(false);
    expect(activeProps).toEqual({
      whileTap: { scale: BUTTON_TAP_SCALE },
      transition: expect.objectContaining({ duration: MOTION_DURATION.fast }),
    });
  });

  it("enforces 48x48px min touch targets on Button, h-12 on Input, and motion-reduce classes", () => {
    const btnHtml = renderToStaticMarkup(
      React.createElement(Button, { size: "icon-sm" }, "X")
    );
    expect(btnHtml).toContain("min-h-12");
    expect(btnHtml).toContain("min-w-12");
    expect(btnHtml).toContain("text-base");
    expect(btnHtml).toContain("motion-reduce:transition-none");
    expect(btnHtml).toContain("motion-reduce:active:scale-100");

    const inputHtml = renderToStaticMarkup(
      React.createElement(Input, { placeholder: "بحث" })
    );
    expect(inputHtml).toContain("h-12");
    expect(inputHtml).toContain("text-base");

    const pageHtml = renderToStaticMarkup(
      React.createElement(
        MotionProvider,
        null,
        React.createElement(
          PageTransition,
          { routeKey: "/files" },
          React.createElement(Skeleton, { className: "h-12 w-full" })
        )
      )
    );
    expect(pageHtml).toContain('data-slot="skeleton"');
    expect(pageHtml).toContain("motion-reduce:animate-none");
  });

  it("includes global @media (prefers-reduced-motion: reduce) and single-source safe-area CSS rules", () => {
    const cssPath = path.resolve(
      import.meta.dirname,
      "../../index.css"
    );
    const css = fs.readFileSync(cssPath, "utf8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
    expect(css).toContain("animation-duration: 0.01ms !important");
    expect(css).toContain("transition-duration: 0.01ms !important");
    expect(css).toContain("--safe-top: env(safe-area-inset-top, 0px)");
    expect(css).toContain("--safe-bottom: env(safe-area-inset-bottom, 0px)");
    expect(css).not.toContain("bgPulse");
    expect(css).not.toContain("rgb-glow");
  });

  it("formats network and technical errors into clear Arabic user messages", () => {
    vi.restoreAllMocks();
    expect(formatArabicError(new Error("Failed to fetch"))).toContain("الاتصال");
    expect(formatArabicError(new Error("Unexpected token < in JSON"))).toContain(
      "الخادم"
    );
    expect(formatArabicError(new Error("HTTP 429 Too Many Requests"))).toContain(
      "تجاوز الحد"
    );
    expect(formatArabicError(new Error("رقم القيد غير صحيح"))).toBe(
      "رقم القيد غير صحيح"
    );
  });
});
