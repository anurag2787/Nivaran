const { policy: defaults, departments: dictionary } = require("../../config/routing");

const stopWords = new Set("a an the is are was were be been being to of for from in on at and or with my our your this that it has have had please near house there very".split(" "));
const stems = { leaking: "leak", leakage: "leak", leaked: "leak", leaks: "leak", drainage: "drain", drains: "drain", overflowing: "overflow", damaged: "damage" };
function tokenize(text) {
  return String(text || "").normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "").match(/[a-z0-9]+/g)?.filter((word) => !stopWords.has(word)).map((word) => stems[word] || (word.length > 4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0, -1) : word)) || [];
}

// At most one insertion, deletion, substitution or adjacent transposition.
// Short tokens and distant spellings never fuzzy-match.
function fuzzyEqual(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  if (a.length === b.length) {
    const differences = [];
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differences.push(i);
    if (differences.length === 1) return true;
    const [i, j] = differences;
    return differences.length === 2 && j === i + 1 && a[i] === b[j] && a[j] === b[i];
  }
  const [short, long] = a.length < b.length ? [a, b] : [b, a];
  let i = 0;
  while (i < short.length && short[i] === long[i]) i++;
  return short.slice(i) === long.slice(i + 1);
}

function scoreText(tokens, entries, field, multiplier, policy) {
  const occupied = new Set();
  const matches = [];
  // Prefer phrases; do not count a word twice within an overlapping phrase.
  const sorted = entries.map((entry) => ({ ...entry, tokens: tokenize(entry.term) }))
    .filter((entry) => entry.tokens.length && Number.isFinite(entry.weight) && entry.weight > 0)
    .sort((a, b) => b.tokens.length - a.tokens.length || b.weight - a.weight);
  for (const entry of sorted) {
    for (let i = 0; i <= tokens.length - entry.tokens.length; i++) {
      const slice = tokens.slice(i, i + entry.tokens.length);
      if (slice.some((_, offset) => occupied.has(i + offset))) continue;
      const exact = slice.every((word, offset) => word === entry.tokens[offset]);
      if (!exact && !slice.every((word, offset) => fuzzyEqual(word, entry.tokens[offset]))) continue;
      const score = entry.weight * multiplier * (exact ? 1 : policy.fuzzyWeight);
      matches.push({ term: entry.term, text: slice.join(" "), field, fuzzy: !exact, score });
      slice.forEach((_, offset) => occupied.add(i + offset));
      break; // Repetition cannot inflate the same keyword's score.
    }
  }
  return matches;
}

function classifyComplaint(issue, departments, overrides = {}) {
  const policy = { ...defaults, ...overrides };
  const title = tokenize(issue.title);
  const description = tokenize(issue.description);
  // "other" is the neutral value saved while automatic categorization is pending.
  const hasCategoryHint = Boolean(issue.category && issue.category !== "other");
  const scores = departments.filter((department) => department.isActive !== false).map((department) => {
    const preset = dictionary[department.code] || {};
    const entries = department.routingKeywords?.length ? department.routingKeywords : preset.keywords || [];
    const categories = department.categoriesHandled?.length ? department.categoriesHandled : preset.categories || [];
    const matches = [
      ...scoreText(title, entries, "title", policy.titleWeight, policy),
      ...scoreText(description, entries, "description", policy.descriptionWeight, policy),
    ];
    const textScore = matches.reduce((sum, match) => sum + match.score, 0);
    const categoryAgreement = hasCategoryHint && categories.includes(issue.category);
    return { departmentId: department._id ? String(department._id) : undefined, code: department.code, category: categories[0] || "other", textScore, categoryAgreement,
      score: textScore + (categoryAgreement ? policy.categoryWeight : 0), matches };
  }).sort((a, b) => b.score - a.score || a.code.localeCompare(b.code));
  const top = scores[0];
  const margin = top?.score ? (top.score - (scores[1]?.score || 0)) / top.score : 0;
  // Policy heuristic, not a statistically calibrated probability.
  // With no legacy category hint, normalize the text/margin weights alone.
  const confidence = top ? Math.min(1, (0.5 * Math.min(top.textScore / 10, 1) + 0.35 * margin + (top.categoryAgreement ? 0.15 : 0)) / (hasCategoryHint ? 1 : 0.85)) : 0;
  let reviewReason = null;
  if (!top || top.textScore < policy.minimumTextScore) reviewReason = "insufficient_keyword_evidence";
  else if (margin < policy.minimumMargin) reviewReason = "ambiguous_departments";
  else if (confidence < policy.confidenceThreshold) reviewReason = "low_classification_confidence";
  return { departmentId: top?.departmentId, departmentCode: top?.code, category: reviewReason ? "other" : top.category, classificationScore: top?.score || 0,
    confidence: Number(confidence.toFixed(3)), margin: Number(margin.toFixed(3)),
    matchedKeywords: top?.matches || [], scores, reviewReason,
    explanation: reviewReason ? `Classification requires review: ${reviewReason}.` : `Highest weighted score for ${top.code}; ${hasCategoryHint ? (top.categoryAgreement ? "existing category agrees" : "text evidence outweighs existing category") : "category inferred from complaint text"}.` };
}

function classificationDetails(result) {
  return { classificationScore: result.classificationScore, confidence: result.confidence,
    margin: result.margin, matchedKeywords: result.matchedKeywords, scores: result.scores,
    detectedDepartmentCode: result.reviewReason ? undefined : result.departmentCode,
    explanation: result.explanation };
}

module.exports = { tokenize, fuzzyEqual, classifyComplaint, classificationDetails };
