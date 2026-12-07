# Auto Department Selector

Nivaran suggests the responsible municipal department by analysing the complaint's title and description. It uses configurable keywords, weighted scoring and conservative spelling matching. It does not use an LLM, paid AI API or external AI service.

## How automatic categorization works

1. **Prepare the text.** Convert the title and description to lowercase, remove punctuation and common filler words, and normalize common word variations. For example, “leaking” and “leakage” become “leak.”
2. **Match department keywords.** Compare the text with each department's dictionary of relevant words and phrases. Specific terms carry more weight than general words. Longer phrases take priority over overlapping individual words, and repeating a keyword does not repeatedly increase its score within the same field.
3. **Handle spelling mistakes.** Allow one insertion, deletion, substitution or adjacent letter swap for words of at least five characters with the same first letter. This catches small mistakes without broadly matching unrelated words.
4. **Calculate scores.** Title matches receive a multiplier of **1.5**, description matches **1**, and fuzzy matches retain **70%** of their keyword weight. New complaints are classified from their text; existing stored category hints remain supported for legacy routing.
5. **Check confidence.** Select the highest-scoring department only when there is enough evidence and sufficient separation from competing departments. Defaults require at least **4** text points, a confidence heuristic of **0.65**, and a relative score margin of **0.2**. Confidence is a configurable decision rule, not a statistically validated probability.

The routing catalog combines the application's existing department presets with database configuration. Configured names and dictionaries take precedence, and inactive departments are excluded. An empty department collection therefore does not force every recognizable complaint into Civic Amenities.

| Issue words or phrases | Suggested department | Category |
|---|---|---|
| Pothole, broken road, footpath | Public Works Department (`PWD`) | Roads |
| Pipeline, water shortage, sewage | Jal Sansthan (`DJB`) | Water |
| Garbage, rubbish, overflowing bins | Nagar Nigam (`LMC`) | Sanitation |
| Streetlight, power failure, transformer | Madhyanchal Vidyut Vitran (`MVVNL`) | Electricity |
| Classroom, school building, teacher | Basic Education Department (`EDU`) | Education |
| Encroachment, public nuisance, illegal construction | Urban Civic Redressal Cell (`CIVIC`) | Other civic issues |

## Citizen confirmation before submission

After completing the form, the citizen clicks **Check department**. This previews the suggestion without saving a complaint. The citizen can keep the suggestion, select another active department, or request administrative review. They must confirm their choice before **Submit** becomes available. Editing the complaint details requires another department check.

For example, **“Water is leaking from a broken pipeline near my house”** matches water-related terms and suggests **DJB / Water & Sewage**, with the **Water** category. The confirmed department and its category are saved before officer assignment. A citizen's change is recorded as `citizen_override` in the audit trail.

## What happens after submission

The system checks GPS coordinates against configured municipal boundaries, then selects an active officer in the confirmed department and jurisdiction with the lowest unresolved workload. Ties favour the least recently assigned officer.

Missing coordinates, jurisdiction data or eligible officers send the complaint for administrative review while preserving its registered category and department. No ward boundaries or officer assignments are invented. Administrators can inspect matched keywords, scores and routing explanations, and make audited corrections.

Configuration is maintained in `backend/src/config/routing.js`; classification, department catalog, geographical checks and officer assignment are implemented in `backend/src/services/routing/`.
