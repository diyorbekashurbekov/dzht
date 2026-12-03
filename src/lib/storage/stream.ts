import "server-only";
import type { Readable } from "node:stream";

/**
 * Файл ағынын браузерге береді.
 * Node-тың өз Readable.toWeb түрлендіргіші көрермен видеоны ортасынан жапқанда
 * «Controller is already closed» қатесін шығарады, сондықтан өзіміз жазғанбыз.
 */
export function webStream(node: Readable): ReadableStream<Uint8Array> {
  const chunks = node[Symbol.asyncIterator]() as AsyncIterator<Uint8Array>;
  node.on("error", () => {});
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        const { done, value } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(value);
      },
      cancel() {
        node.destroy();
      },
    },
    { highWaterMark: 1 },
  );
}
