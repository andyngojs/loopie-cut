/**
 * Maps positions in the audio fed to the voice detector back to video time. Each block of audio
 * is recorded with the video time it covers, so pauses and playback speed are accounted for.
 */
(() => {
  function createSampleClock() {
    let blocks = [];
    let total = 0;

    return {
      add(sampleCount, startTime, endTime) {
        blocks.push({ from: total, to: total + sampleCount, startTime, endTime });
        total += sampleCount;
      },

      toTime(sample) {
        if (blocks.length === 0) return 0;
        const block =
          blocks.find((b) => sample < b.to) || blocks[blocks.length - 1];
        const ratio = (sample - block.from) / (block.to - block.from);
        const clamped = Math.min(Math.max(ratio, 0), 1);
        return block.startTime + clamped * (block.endTime - block.startTime);
      },

      forgetBefore(sample) {
        blocks = blocks.filter((b) => b.to > sample);
      },
    };
  }

  globalThis.LoopieSampleClock = { createSampleClock };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { createSampleClock };
  }
})();
