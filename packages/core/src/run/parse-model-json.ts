/** Models sometimes wrap a JSON answer in a markdown fence (```json ... ```)
 * even when asked for bare JSON. Remove one surrounding fence; leave anything
 * else untouched so truly broken output still fails loudly. */
export function stripJsonFence(text: string): string {
  const m = text.trim().match(/^```[a-zA-Z]*\s*\n([\s\S]*?)\n?```$/);
  return m ? m[1] : text;
}

/**
 * JSON.parse for a model's answer, forgiving two slips that leave the answer
 * itself intact: a markdown fence around it, and `\'` inside a string (legal in
 * JavaScript, not in JSON). Both were seen on talmud.dev, on verse notes that
 * were otherwise complete. Valid JSON is never touched, and anything else still
 * throws the original error.
 */
export function parseModelJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch (err) {
    // Read escapes in pairs, so the `\\` in `\\'` is not mistaken for `\'`.
    const fixed = stripJsonFence(text).replace(/\\([\s\S])/g, (pair, c) => (c === "'" ? c : pair));
    try {
      return JSON.parse(fixed);
    } catch {
      throw err;
    }
  }
}
