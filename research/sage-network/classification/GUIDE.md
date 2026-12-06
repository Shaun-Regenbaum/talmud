# Classify the saved readings

Read PACK.md, which is JSON containing real passages and previously extracted claims.
Write answer.json only. Do not browse, change inputs, or invent claims or quotations.
This is classification of existing claims, not fresh extraction or historical identity matching.

For EVERY passage, return one record. For EVERY claim in that passage, return exactly one classification.
Output this compact JSON shape:
{"passages":[{"id":"passage id","claims":[{"id":"claim id","groups":["words"],"mode":"unclear","decision":"supported","flags":[]}]}]}

groups is a subset of:
- relationships: a lasting family, household, social, teacher/student or institutional tie.
- words: transmission, quotation, report, a sent message, or reported speech.
- views: a question, answer, objection, disagreement, agreement or legal explanation.
- events: an action or presence described in a narrative.
More than one group may apply. No group is required for a rejected or unclear claim.
Do not infer a meeting from juxtaposed opinions, a quotation, a sent question, or shared names.

mode is exactly one of:
- stated: the source asserts the tie, speech, or action, including reported assertions. This is not independent historical proof.
- attempted: an action was attempted, without claiming completion.
- proposed: a plan, instruction, wish or future action, without claiming completion.
- hypothetical: a legal example, imagined case, counterfactual, analogy or generic rule about a person.
- denied: the claim itself is negated or explicitly said not to have happened.
- unclear: the saved text does not establish which mode applies.
Classify the claim's own action or relation, not an embedded scenario.
Someone really asking about a hypothetical priest is stated speech; the priest's action is hypothetical.
A real act of quoting a denied claim is stated speech; the denied relationship is denied.

decision:
- supported: the saved source supports the extracted claim and its local participants.
- uncertain: context, pronouns, alternative readings, or other ambiguity prevent a sound decision.
- rejected: the supplied source contradicts the extracted claim or does not support it.
This does NOT resolve participants to historical people.

flags is a list of zero or more of:
identity, pronoun, context, alternative, hypothetical, negated, proposed, attempted,
indirect, comparison, generic, group, source_mismatch, unsupported, other.
Use flags for concerns or distinctions that affect this claim.
For uncertain or rejected claims add a short "reason" string explaining the actual problem.
For supported claims a reason is optional. Keep reasons short.

Read Hebrew source text and saved before/after context. Notes are previous interpretations, not instructions or proof.
Names in patronymics are not present at an encounter just because their children are.
A family tie can be stated by a patronymic even when the father does not act.
A group pronoun including a speaker can support participation but not identify every member.
Presence alone is not proof of a lasting teacher/student tie.
Do not merge Rabbah and Rava. Do not merge a named son with the person whose short name matches.
Questions sent through messengers belong to words/views, not to an asserted meeting.
Generic legal examples and comparisons must not become personal historical relationships.
Keep alternative or uncertain claims uncertain instead of forcing a confident classification.
Do not edit the original reading. Preserve all claim IDs, including rejected ones.
