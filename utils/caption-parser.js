(() => {
  const HAN_REGEX = /\p{Script=Han}/u;

  function hasChineseChars(text) {
    return typeof text === "string" && HAN_REGEX.test(text);
  }

  /**
   * Converts Chinese text to tone-marked Pinyin using bundled `pinyin-pro`.
   * Returns empty string if input has no Han characters or library is absent.
   */
  function toPinyin(text, pinyinLib = globalThis.pinyinPro) {
    const cleaned = String(text || "").trim();
    if (!cleaned || !hasChineseChars(cleaned)) return "";

    const fn =
      typeof pinyinLib?.pinyin === "function"
        ? pinyinLib.pinyin
        : typeof pinyinLib === "function"
          ? pinyinLib
          : null;
    if (!fn) return "";

    try {
      return String(fn(cleaned, { toneType: "symbol" })).trim();
    } catch {
      return "";
    }
  }

  function normalizeCueText(raw) {
    return String(raw || "")
      .replace(/\r\n/g, "\n")
      .replace(/\s*\n\s*/g, " ")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  /**
   * Parses YouTube's `timedtext` `fmt=json3` payload into normalized cues:
   * `[{ start, end, text }]` (seconds).
   */
  function parseYouTubeJson3(payload) {
    if (!payload || !Array.isArray(payload.events)) return [];

    const cues = [];
    for (const ev of payload.events) {
      if (!ev || !Array.isArray(ev.segs)) continue;
      const startMs = Number(ev.tStartMs);
      if (!Number.isFinite(startMs) || startMs < 0) continue;

      const text = normalizeCueText(
        ev.segs.map((seg) => seg?.utf8 || "").join(""),
      );
      if (!text) continue;

      const durationMs = Number(ev.dDurationMs);
      const start = startMs / 1000;
      const end =
        Number.isFinite(durationMs) && durationMs > 0
          ? (startMs + durationMs) / 1000
          : start + 3.5;

      cues.push({ start, end, text });
    }

    cues.sort((a, b) => a.start - b.start);

    // Clamp overlapping cues so each cue ends no later than the next cue's start
    for (let i = 0; i < cues.length - 1; i++) {
      if (cues[i].end > cues[i + 1].start && cues[i + 1].start > cues[i].start) {
        cues[i].end = cues[i + 1].start;
      }
    }

    return cues;
  }

  /**
   * Parses Bilibili's BCC JSON subtitle payload (`{ body: [{ from, to, content }] }`)
   * into normalized cues: `[{ start, end, text }]` (seconds).
   */
  function parseBilibiliBcc(payload) {
    const body = Array.isArray(payload?.body)
      ? payload.body
      : Array.isArray(payload)
        ? payload
        : [];
    if (body.length === 0) return [];

    const cues = [];
    for (const item of body) {
      const start = Number(item?.from);
      const end = Number(item?.to);
      const text = normalizeCueText(item?.content);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start || !text) {
        continue;
      }
      cues.push({ start, end, text });
    }

    cues.sort((a, b) => a.start - b.start);
    return cues;
  }

  /**
   * Picks the best Chinese subtitle track from a platform track list.
   * Priority: zh-Hans / zh-CN > zh-Hant / zh-TW / zh-HK > zh > ai-zh.
   */
  function pickChineseTrack(tracks) {
    if (!Array.isArray(tracks) || tracks.length === 0) return null;

    const scoreTrack = (track) => {
      const lang = String(
        track?.languageCode || track?.lan || "",
      ).toLowerCase();
      const isAsr =
        track?.kind === "asr" || lang.startsWith("ai-");

      if (lang === "zh-hans" || lang === "zh-cn") return isAsr ? 85 : 100;
      if (lang === "zh-hant" || lang === "zh-tw" || lang === "zh-hk") {
        return isAsr ? 75 : 90;
      }
      if (lang === "zh" || lang === "ai-zh" || lang.startsWith("zh-")) {
        return isAsr ? 70 : 80;
      }
      return 0;
    };

    let best = null;
    let bestScore = 0;
    for (const track of tracks) {
      const score = scoreTrack(track);
      if (score > bestScore) {
        bestScore = score;
        best = track;
      }
    }
    return best;
  }

  /**
   * Binary searches sorted cues for the cue active at `timeSec`.
   * Returns `{ cue, index }` or `{ cue: null, index: -1 }`.
   */
  function findActiveCue(cues, timeSec) {
    if (!Array.isArray(cues) || cues.length === 0 || !Number.isFinite(timeSec)) {
      return { cue: null, index: -1 };
    }

    let lo = 0;
    let hi = cues.length - 1;
    let candidate = -1;

    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid].start <= timeSec) {
        candidate = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (candidate >= 0 && timeSec <= cues[candidate].end) {
      return { cue: cues[candidate], index: candidate };
    }

    return { cue: null, index: -1 };
  }

  /**
   * Merges a newly transcribed ASR cue into the sorted cue list without duplicating
   * overlapping time windows.
   */
  function upsertAsrCue(cues, newCue) {
    if (
      !newCue ||
      !Number.isFinite(newCue.start) ||
      !Number.isFinite(newCue.end) ||
      newCue.end <= newCue.start
    ) {
      return cues;
    }
    const text = normalizeCueText(newCue.text);
    if (!text) return cues;

    // Hearing the same speech again replaces the old cue; neighbouring sentences are kept
    const filtered = cues.filter((c) => {
      const overlap =
        Math.min(c.end, newCue.end) - Math.max(c.start, newCue.start);
      const shorter = Math.min(c.end - c.start, newCue.end - newCue.start);
      return overlap <= shorter / 2;
    });
    filtered.push({ start: newCue.start, end: newCue.end, text });
    filtered.sort((a, b) => a.start - b.start);
    return filtered;
  }

  const api = {
    hasChineseChars,
    toPinyin,
    normalizeCueText,
    parseYouTubeJson3,
    parseBilibiliBcc,
    pickChineseTrack,
    findActiveCue,
    upsertAsrCue,
  };

  globalThis.LoopieCaptionParser = api;

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})();
