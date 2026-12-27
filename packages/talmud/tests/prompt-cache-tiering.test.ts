import { describe, expect, it } from 'vitest';
import { CODE_ENRICHMENTS } from '../src/worker/code-marks';

/**
 * Prompt-cache tiering regression guard.
 *
 * Per-instance enrichments run 5-30 times on the same daf. Every daf-constant
 * block (gemara, commentaries, mishnayot, rabbi list, daf glossary) must appear
 * BEFORE `{{mark_input}}` in both the English and Hebrew user templates so the
 * provider's prefix cache hits across all instances on the page.
 */
describe('prompt cache tiering on per-instance enrichments', () => {
  const checked: Array<{ id: string; sharedTokens: string[]; varyingTokens: string[] }> = [
    {
      id: 'argument.background',
      sharedTokens: ['{{gemara_he}}', '{{commentaries}}'],
      varyingTokens: ['{{mishna}}', '{{mark_input}}'],
    },
    {
      id: 'argument.synthesis',
      sharedTokens: [
        '{{commentaries}}',
        '{{anchors.rabbi}}',
        '{{depends.daf-background.concepts}}',
      ],
      varyingTokens: ['{{mishna}}', '{{mark_input}}'],
    },
    {
      id: 'argument-move.commentaries',
      sharedTokens: ['{{gemara_he}}', '{{commentaries}}'],
      varyingTokens: ['{{mark_input}}'],
    },
    {
      id: 'argument-move.synthesis',
      sharedTokens: ['{{anchors.argument-move}}', '{{gemara_he}}', '{{anchors.rabbi}}'],
      varyingTokens: ['{{mark_input}}'],
    },
    {
      id: 'pesukim.why-here',
      sharedTokens: ['{{gemara_he}}', '{{commentaries}}'],
      varyingTokens: ['{{mark_input}}'],
    },
    {
      id: 'pesukim.mechanism',
      sharedTokens: ['{{gemara_he}}', '{{commentaries}}'],
      varyingTokens: ['{{mark_input}}'],
    },
    {
      id: 'pesukim.landing',
      sharedTokens: ['{{gemara_he}}', '{{anchors.rabbi}}'],
      varyingTokens: ['{{mark_input}}'],
    },
    {
      id: 'pesukim.synthesis',
      sharedTokens: ['{{gemara_he}}', '{{anchors.rabbi}}'],
      varyingTokens: ['{{mark_input}}'],
    },
  ];

  for (const { id, sharedTokens, varyingTokens } of checked) {
    it(`${id} puts daf-constant blocks before per-instance inputs in EN and HE`, () => {
      const def = CODE_ENRICHMENTS.find((e) => e.id === id);
      expect(def, `missing enrichment ${id}`).toBeDefined();
      const ext = def?.extractor as {
        user_prompt_template?: string;
        user_prompt_template_he?: string;
      };
      for (const [label, tpl] of [
        ['en', ext.user_prompt_template],
        ['he', ext.user_prompt_template_he],
      ] as const) {
        expect(tpl, `${id} (${label}) missing user template`).toBeTruthy();
        const firstVaryingPos = Math.min(
          ...varyingTokens.map((v) => {
            const p = tpl!.indexOf(v);
            expect(p, `${id} (${label}) missing ${v}`).toBeGreaterThan(-1);
            return p;
          }),
        );
        for (const token of sharedTokens) {
          const pos = tpl!.indexOf(token);
          expect(pos, `${id} (${label}) missing ${token}`).toBeGreaterThan(-1);
          expect(
            pos,
            `${id} (${label}): ${token} must come before per-instance inputs for prefix caching`,
          ).toBeLessThan(firstVaryingPos);
        }
      }
    });
  }
});
