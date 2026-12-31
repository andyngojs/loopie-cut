/**
 * The SenseVoice Small speech model, pinned to one revision. Shared by the offscreen page and
 * its workers.
 *
 * The file lives in the extension's own origin-private file system, so Chrome deletes it when
 * the extension is uninstalled. An extension cannot run code of its own at that point.
 */
(() => {
  const FILE_NAME = "sense-voice-small-int8-2024-07-17.onnx";

  globalThis.LoopieAsrModel = {
    URL: "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/2365baeacb507f821a0c8120fcee3d484dba7a07/model.int8.onnx",
    SIZE: 239233841,
    SHA256: "c71f0ce00bec95b07744e116345e33d8cbbe08cef896382cf907bf4b51a2cd51",
    FILE_NAME,
    // Renamed to FILE_NAME only after the hash matches, so FILE_NAME always means "complete".
    PARTIAL_NAME: `${FILE_NAME}.part`,

    async isDownloaded() {
      try {
        const root = await navigator.storage.getDirectory();
        const handle = await root.getFileHandle(FILE_NAME);
        return (await handle.getFile()).size === this.SIZE;
      } catch {
        return false;
      }
    },

    async removeFiles() {
      const root = await navigator.storage.getDirectory();
      for await (const name of root.keys()) {
        // A worker that was just stopped can hold its file lock a moment longer
        for (let attempt = 1; ; attempt++) {
          try {
            await root.removeEntry(name, { recursive: true });
            break;
          } catch (err) {
            if (attempt === 10) throw err;
            await new Promise((resolve) => setTimeout(resolve, 200));
          }
        }
      }
    },
  };
})();
