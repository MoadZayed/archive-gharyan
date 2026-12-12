import bcrypt from "bcrypt";
import legacyBcrypt from "bcryptjs";
import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../auth";
import { createPasswordQueue, PasswordQueueFullError } from "../_core/passwordQueue";

describe("native password verification", () => {
  it.each([
    ["ASCII", "Load-Test_2026!"],
    ["Arabic and Unicode", "كلمة مرور طَلَبَة 🔐 ٢٠٢٦"],
    ["multiple UTF-8 bytes at the bcrypt limit", "ش".repeat(36) + "ب"],
    ["embedded NUL", "اختبار\0كلمة المرور"],
  ])("reads the old cost-12 hashes for %s", async (_label, password) => {
    const legacyHash = await legacyBcrypt.hash(password, 12);
    expect(await verifyPassword(password, legacyHash)).toBe(true);
    expect(await verifyPassword("different-password", legacyHash)).toBe(false);
    expect(await verifyPassword(password, "$2a$" + legacyHash.slice(4))).toBe(true);
    expect(await verifyPassword(password, "$2y$" + legacyHash.slice(4))).toBe(true);
  });

  it("produces cost-12 hashes readable by the legacy implementation and rejects an invalid hash", async () => {
    const password = "بصمة جديدةّ 🔑";
    const hash = await hashPassword(password);
    expect(bcrypt.getRounds(hash)).toBe(12);
    expect(await legacyBcrypt.compare(password, hash)).toBe(true);
    expect(await verifyPassword(password, "$2b$invalid")).toBe(false);
  });
});

describe("password queue", () => {
  it("bounds active and waiting work, preserves FIFO, and recovers from a worker error", async () => {
    const run = createPasswordQueue(2, 2);
    const started: number[] = [];
    const release: Array<() => void> = [];
    const fail = new Error("test failure");
    const work = (index: number) => run(async () => {
      started.push(index);
      await new Promise<void>(resolve => { release[index] = resolve; });
      if (index === 0) throw fail;
      return index;
    });
    const first = work(0).catch(err => err);
    const second = work(1);
    const third = work(2);
    const fourth = work(3);
    const overflow = await run(async () => -1).catch(err => err);
    expect(overflow).toBeInstanceOf(PasswordQueueFullError);
    expect(overflow).toMatchObject({ code: "TOO_MANY_REQUESTS", message: expect.stringContaining("حاول مرة أخرى") });
    expect(started).toEqual([0, 1]);
    release[0]();
    expect(await first).toBe(fail);
    await new Promise(resolve => setImmediate(resolve));
    expect(started).toEqual([0, 1, 2]);
    release[1]();
    expect(await second).toBe(1);
    await new Promise(resolve => setImmediate(resolve));
    expect(started).toEqual([0, 1, 2, 3]);
    release[2]();
    release[3]();
    expect(await Promise.all([third, fourth])).toEqual([2, 3]);
  });
});
