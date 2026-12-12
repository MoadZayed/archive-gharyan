import { TRPCError } from "@trpc/server";

export class PasswordQueueFullError extends TRPCError {
  constructor() {
    super({ code: "TOO_MANY_REQUESTS", message: "ضغط كبير على تسجيل الدخول حالياً. انتظر قليلاً ثم حاول مرة أخرى." });
  }
}

export function createPasswordQueue(concurrency: number, maxWaiting: number) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || !Number.isInteger(maxWaiting) || maxWaiting < 0) {
    throw new RangeError("Invalid password queue limits");
  }

  let active = 0;
  const waiting: Array<() => void> = [];

  return function run<T>(work: () => Promise<T>): Promise<T> {
    if (active >= concurrency && waiting.length >= maxWaiting) {
      return Promise.reject(new PasswordQueueFullError());
    }

    return new Promise<T>((resolve, reject) => {
      const start = () => {
        active++;
        void Promise.resolve().then(work).then(resolve, reject).finally(() => {
          active--;
          waiting.shift()?.();
        });
      };

      if (active < concurrency) start();
      else waiting.push(start);
    });
  };
}
