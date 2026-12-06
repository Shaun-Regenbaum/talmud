# Read identities and connections

Read PACK.md. These are real saved source passages, existing extractions, and possible registry entries. Write answer.json. Do not browse. Existing readings and registry biographies are clues, not proof. Use the supplied Hebrew and its before/after context.

The task has two separate questions: which local people interact, and which historical people those local people could be. Do not discard a clear interaction just because its direction, outcome or historical identity is uncertain. Ordinary pronouns and ordinary marriage expressions can be resolved from clear context. A failed attempt at laughter can still establish an encounter. A question about a hypothetical woman is a real question between its named speakers. Generic characters within that question are not historical people.

For each passage return exactly:
{"passages":[{"id":"...","people":[{"id":"A","status":"identified","slug":"registry-slug","candidates":["registry-slug"],"reason":"...","quote":"exact source substring","location":"passage"}],"claims":[{"id":"s0","connection":"yes","reason":"..."}],"connections":[{"a":"A","b":"B","kind":"asks","setting":"encounter","status":"supported","quote":"exact source substring","location":"passage","claimIds":["s0"],"reason":"..."}]}]}

Include every input person and every input claim exactly once in people/claims. Connections may contain multiple records, or be empty. Never invent local person IDs or registry slugs.

Person status: identified, ambiguous, unlisted, unnamed. Only identified has a non-null slug. Candidates must be supplied registry slugs for that local person. Identified requires positive contextual evidence, not merely one supplied candidate. A familiar short name can still denote an unlisted namesake. Use ambiguous for insufficient evidence, unlisted when the source establishes a distinct named person but supplied candidates do not fit, unnamed for unnamed people or groups. Keep named fathers inside patronymics: they establish family connections but not presence. Do not merge people solely because names match. Different circles of partners are clues, not proof of different people. Existing dates and index assignments may be wrong; explain conflicts instead of forcing agreement.

Claim connection: yes, no, uncertain. This concerns whether the claim supports any connection between its identifiable local participants, not whether its original detailed label was correct. No for hypothetical actors, sample litigants, or attribution to the wrong participant. Intellectual engagement and family ties count. Direction uncertain does not mean connection uncertain. Do not restore a rejected connection without quoting evidence and explaining why.

Connection kind: asks, answers, speaks, debates, supports, cites, explains, present_with, acts_toward, parent_of, spouse_of, sibling_of, teacher_of, learned_from, father_in_law_of, other. Setting: encounter, intellectual, family, correspondence, unclear. Status: supported or uncertain.

Use encounter only when the text narrates meeting, presence, or direct exchange, not merely opinions placed alongside one another. Responding to an earlier teaching is intellectual. A sent message is correspondence. Preserve uncertainty about physical presence without erasing intellectual engagement. A single learning episode can be learned_from without asserting a lasting teacher_of tie. Family links can include identifiable unnamed relatives. For a derived father_in_law_of connection, list the supporting parent/spouse claim IDs and explain both steps; do not guess an unnamed relative's name. Preserve competing readings.

Quote must occur exactly in source[location], where location is passage, before, or after. Reasons should be short and specific. These decisions are a sample for review; they do not publish changes to the app.

Every claim marked yes must be referenced by at least one connection. Every supported connection must reference at least one yes claim. If participants or the connection itself remain uncertain, use an uncertain connection and explain what is missing.

Candidate matching includes broad first-name and abbreviation matches. These are deliberately inclusive. A supplied entry is not evidence of identity. Registry suffixes such as (I) and (II) require evidence distinguishing those bearers; a shared father name or a biography alone is not sufficient. Every identified status remains a proposal for cross-passage review.
