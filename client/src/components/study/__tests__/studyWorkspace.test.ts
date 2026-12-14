import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Router } from "wouter";
import { MotionProvider } from "@/lib/motion";
import StudyCat from "../StudyCat";
import { extractYoutubeVideoId } from "../YoutubeAmbience";
import {
  POMODORO_PRESETS,
  PomodoroProvider,
  readSavedPomodoro,
} from "@/contexts/PomodoroContext";
import YoutubeAmbience from "../YoutubeAmbience";
import { InlineStudyFocusBar } from "../InPlatformPomodoroDock";

describe("Study Focus Workspace & In-Platform Pomodoro", () => {
  it("extracts valid 11-character YouTube video IDs from supported URL formats and rejects non-YouTube URLs", () => {
    expect(
      extractYoutubeVideoId("https://www.youtube.com/watch?v=jfKfPfyJRdk")
    ).toBe("jfKfPfyJRdk");
    expect(extractYoutubeVideoId("https://youtu.be/mPZkdNFkNps?si=abc")).toBe(
      "mPZkdNFkNps"
    );
    expect(
      extractYoutubeVideoId("https://music.youtube.com/watch?v=lTRiuFIWV54")
    ).toBe("lTRiuFIWV54");
    expect(
      extractYoutubeVideoId("https://www.youtube.com/live/jfKfPfyJRdk")
    ).toBe("jfKfPfyJRdk");
    expect(extractYoutubeVideoId("jfKfPfyJRdk")).toBe("jfKfPfyJRdk");

    expect(extractYoutubeVideoId("https://vimeo.com/12345678901")).toBeNull();
    expect(extractYoutubeVideoId("https://evil-youtube.com/watch?v=jfKfPfyJRdk")).toBeNull();
    expect(extractYoutubeVideoId("")).toBeNull();
  });

  it("renders StudyCat across idle, focus, and break moods with accessible labels", () => {
    const idleHtml = renderToStaticMarkup(
      React.createElement(
        MotionProvider,
        null,
        React.createElement(StudyCat, { mood: "idle" })
      )
    );
    expect(idleHtml).toContain("مشمش مستعد لجلسة مذاكرة جديدة");

    const focusHtml = renderToStaticMarkup(
      React.createElement(
        MotionProvider,
        null,
        React.createElement(StudyCat, { mood: "focus" })
      )
    );
    expect(focusHtml).toContain("مشمش يذاكر ويدوّن الملاحظات معك");

    const breakHtml = renderToStaticMarkup(
      React.createElement(
        MotionProvider,
        null,
        React.createElement(StudyCat, { mood: "break" })
      )
    );
    expect(breakHtml).toContain("مشمش يأخذ قيلولة الاستراحة");
  });

  it("does not mount any YouTube iframe before explicit user activation and renders in-platform study bar", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Router,
        { ssrPath: "/library" },
        React.createElement(
          PomodoroProvider,
          null,
          React.createElement(YoutubeAmbience),
          React.createElement(InlineStudyFocusBar, {
            defaultGoal: "ITGS222 - تراكيب البيانات",
          })
        )
      )
    );
    expect(html).not.toContain("<iframe");
    expect(html).toContain("خلفية يوتيوب للمذاكرة فقط");
    expect(html).toContain("ITGS222 - تراكيب البيانات");
    expect(html).toContain("25:00");
  });

  it("falls back safely to a 25-minute focus session when local storage is unavailable", () => {
    const fallback = readSavedPomodoro();
    expect(fallback.mode).toBe("focus");
    expect(fallback.secondsLeft).toBe(POMODORO_PRESETS.focus.minutes * 60);
    expect(fallback.running).toBe(false);
  });
});
