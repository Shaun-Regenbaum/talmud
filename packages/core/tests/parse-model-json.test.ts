import { describe, expect, it } from 'vitest';
import { parseModelJson, stripJsonFence } from '../src/run/parse-model-json';

describe('stripJsonFence', () => {
  it('removes a json fence', () => {
    expect(JSON.parse(stripJsonFence('```json\n{"a":1}\n```'))).toEqual({ a: 1 });
  });
  it('removes a js fence with spaces around it', () => {
    expect(JSON.parse(stripJsonFence('  ```js\n{"a":1}\n```  '))).toEqual({ a: 1 });
  });
  it('leaves bare JSON and broken output alone', () => {
    expect(stripJsonFence('{"a":1}')).toBe('{"a":1}');
    expect(stripJsonFence('{"a":')).toBe('{"a":');
  });
});

describe('parseModelJson', () => {
  // Shortened from two real answers that talmud.dev threw away on 2026-12-22.
  it("reads an escaped apostrophe (Arakhin 33a, pesukim.synthesis: לַה\\')", () => {
    const raw = String.raw`{
  "synthesis": "Vayikra 27:21 — 'וְהָיָה הַשָּׂדֶה בְּצֵאתוֹ בַיֹּבֵל קֹדֶשׁ לַה\'' — diverts it"
}`;
    expect(() => JSON.parse(raw)).toThrow(/Bad escaped character/);
    expect(parseModelJson(raw)).toEqual({
      synthesis: "Vayikra 27:21 — 'וְהָיָה הַשָּׂדֶה בְּצֵאתוֹ בַיֹּבֵל קֹדֶשׁ לַה'' — diverts it",
    });
  });
  it('reads an answer in a code fence (Arakhin 32a, Hebrew pesukim.synthesis)', () => {
    const raw = '```json\n{\n  "synthesis": "הפסוק \\"אֵין־לָהֶם חֹמָה סָבִיב\\" יושב בפרשת בהר"\n}\n```';
    expect(parseModelJson(raw)).toEqual({
      synthesis: 'הפסוק "אֵין־לָהֶם חֹמָה סָבִיב" יושב בפרשת בהר',
    });
  });
  it('never changes valid JSON, even when it holds a backslash before an apostrophe', () => {
    const value = { a: "\\'", b: '```json\n{}\n```' };
    expect(parseModelJson(JSON.stringify(value))).toEqual(value);
    // The same escaped backslash, inside an answer that does need repair.
    expect(parseModelJson(`\`\`\`json\n${JSON.stringify(value)}\n\`\`\``)).toEqual(value);
  });
  it('still throws the original error for an answer that is really broken', () => {
    expect(() => parseModelJson('{"a": "cut off')).toThrow(SyntaxError);
    expect(() => parseModelJson('{"a": "ר"ש אומר"}')).toThrow(SyntaxError);
    expect(() => parseModelJson('')).toThrow(SyntaxError);
  });
});
