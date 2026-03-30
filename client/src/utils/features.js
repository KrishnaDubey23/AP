/**
 * Client-side feature extraction from transcribed speech
 */

/** Minimum gap (ms) between recognition updates to count as a pause */
export const PAUSE_GAP_MS = 1200;

/**
 * Count words (whitespace-separated tokens)
 */
export function countWords(text) {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Speech rate: words per minute from total duration
 * @param {string} text
 * @param {number} durationMs
 */
export function computeSpeechRate(text, durationMs) {
  const words = countWords(text);
  const minutes = durationMs / 60000;
  if (minutes <= 0) return 0;
  return Math.round(words / minutes);
}

/**
 * Hesitation fillers from spec
 */
const HESITATION_PATTERN = /\b(um|uh|hmm|like)\b/gi;

/**
 * Count hesitation tokens (case-insensitive, word boundaries)
 */
export function countHesitationWords(text) {
  const matches = text.match(HESITATION_PATTERN);
  return matches ? matches.length : 0;
}

/**
 * Consecutive word repetition (basic): "the the" counts once
 */
export function countConsecutiveRepetitions(text) {
  const tokens = text.toLowerCase().match(/\b[\w']+\b/g) || [];
  let count = 0;
  for (let i = 1; i < tokens.length; i += 1) {
    if (tokens[i] === tokens[i - 1]) count += 1;
  }
  return count;
}

/**
 * When recognition yields new text at `now`, compare to last update time.
 * If gap exceeds threshold and we've already seen speech, count one pause.
 * @param {object} opts
 * @param {number} opts.now - timestamp ms
 * @param {number|null} opts.lastResultAt - previous onresult time
 * @param {boolean} opts.hasSpeech - whether any non-empty transcript existed before this update
 */
export function bumpPauseFromGap({ now, lastResultAt, hasSpeech }) {
  if (lastResultAt == null || !hasSpeech) return 0;
  if (now - lastResultAt >= PAUSE_GAP_MS) return 1;
  return 0;
}
