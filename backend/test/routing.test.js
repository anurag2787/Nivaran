const { test } = require("node:test");
const assert = require("node:assert/strict");
const { classifyComplaint, tokenize, fuzzyEqual } = require("../src/services/routing/classification");
const { validCoordinates, resolveJurisdiction } = require("../src/services/routing/geography");
const { rankOfficers } = require("../src/services/routing/officerAssignment");
const { canManageIssue, presentIssue } = require("../src/services/routing/permissions");
const { departments } = require("../src/config/routing");
const Department = require("../src/models/Department");
const Issue = require("../src/models/Issue");

const candidates = Object.keys(departments).map((code) => ({ _id: code, code }));
const classify = (title, description = title, category = "other", policy) => classifyComplaint({ title, description, category }, candidates, policy);

test("classifies each existing municipal category using text evidence", () => {
  for (const [text, category, code] of [
    ["Deep pothole in broken road", "roads", "PWD"],
    ["Water leaking from pipeline", "water", "DJB"],
    ["Garbage and overflowing bins", "sanitation", "LMC"],
    ["Streetlight blackout and power outage", "electricity", "MVVNL"],
    ["School building classroom damage", "education", "EDU"],
    ["Illegal construction and encroachment", "other", "CIVIC"],
  ]) {
    const result = classify(text, text, category);
    assert.equal(result.departmentCode, code);
    assert.equal(result.reviewReason, null);
  }
});

test("infers categories from text without a citizen-selected category", () => {
  for (const [text, category] of [
    ["Deep pothole in broken road", "roads"],
    ["Water leaking from pipeline", "water"],
    ["Garbage and overflowing bins", "sanitation"],
    ["Streetlight blackout and power outage", "electricity"],
    ["School building classroom damage", "education"],
    ["Illegal construction and encroachment", "other"],
  ]) {
    const result = classifyComplaint({ title: text, description: text }, candidates);
    assert.equal(result.category, category);
    assert.equal(result.reviewReason, null);
    assert.ok(result.scores.every((score) => !score.categoryAgreement));
  }
  const unknown = classifyComplaint({ title: "Unknown anomaly", description: "Unusual phenomenon", category: "other" }, candidates);
  assert.equal(unknown.category, "other");
  assert.ok(unknown.scores.every((score) => score.score === 0));
});

test("strong text overrides a citizen's incorrect category", () => {
  const result = classify("Water leaking from a broken pipeline", "Water main has burst", "roads");
  assert.equal(result.departmentCode, "DJB");
  assert.equal(result.reviewReason, null);
  assert.match(result.explanation, /outweighs/);
});

test("normalizes phrases, inflections, case and stop words", () => {
  assert.deepEqual(tokenize("The PIPES are leaking near my house!"), ["pipe", "leak"]);
  assert.equal(classify("Rubbish overflowing", "Trash and litter on pavement", "sanitation").departmentCode, "LMC");
});

test("handles common spelling mistakes with conservative fuzzy matching", () => {
  const result = classify("Watter leaking from pipline", "Pipline is leaking continously");
  assert.equal(result.departmentCode, "DJB");
  assert.equal(result.reviewReason, null);
  assert.ok(result.matchedKeywords.some((match) => match.fuzzy));
  assert.equal(fuzzyEqual("pipelien", "pipeline"), true);
  assert.equal(fuzzyEqual("train", "drain"), false);
  assert.equal(fuzzyEqual("main", "rain"), false);
  assert.equal(fuzzyEqual("electric", "electricity"), false);
});

test("routes multi-department ambiguity for manual review", () => {
  assert.equal(classify("Pothole and pipeline", "Broken road and broken water main").reviewReason, "ambiguous_departments");
});

test("empty, vague, unknown and category-only complaints require review", () => {
  for (const [title, description] of [["", ""], ["Please fix", "Bad issue in my area"], ["Unknown anomaly", "Unusual phenomenon"]]) {
    assert.equal(classify(title, description, "roads").reviewReason, "insufficient_keyword_evidence");
  }
});

test("confidence and competing-score margin thresholds are configurable", () => {
  assert.equal(classify("pipeline", "", "water", { confidenceThreshold: 1 }).reviewReason, "low_classification_confidence");
  assert.equal(classify("Pothole and pipeline", "Broken road and water main", "roads", { minimumMargin: 0.5 }).reviewReason, "ambiguous_departments");
});

test("repeated keywords cannot inflate scores; title has greater weight", () => {
  const once = classify("pipeline", "", "water");
  const repeated = classify("pipeline pipeline pipeline", "", "water");
  assert.equal(once.classificationScore, repeated.classificationScore);
  assert.ok(once.classificationScore > classify("", "pipeline", "water").classificationScore);
});

test("department dictionaries, category mappings and active state are configurable", () => {
  const custom = [{ _id: "custom", code: "CUSTOM", categoriesHandled: ["other"], routingKeywords: [{ term: "fallen tree", weight: 8 }] }];
  assert.equal(classifyComplaint({ title: "Fallen tree", description: "Fallen tree", category: "other" }, custom).departmentCode, "CUSTOM");
  assert.equal(classifyComplaint({ title: "pipeline", category: "water" }, [{ _id: "x", code: "DJB", isActive: false }]).reviewReason, "insufficient_keyword_evidence");
});

test("rejects missing, invalid and coerced GPS values, while accepting zero", async () => {
  for (const coordinates of [null, {}, { lat: 91, lng: 0 }, { lat: 0, lng: 181 }, { lat: NaN, lng: 2 }, { lat: "26", lng: 80 }]) assert.ok(!validCoordinates(coordinates));
  assert.ok(validCoordinates({ lat: 0, lng: 0 }));
  assert.equal((await resolveJurisdiction({}, {})).reviewReason, "missing_coordinates");
  assert.equal((await resolveJurisdiction({}, { coordinates: { lat: 100, lng: 0 } })).reviewReason, "invalid_coordinates");
  assert.equal((await resolveJurisdiction({}, { coordinates: { lat: 26, lng: 80 } })).reviewReason, "missing_jurisdiction_data");
});

test("officer selection prioritizes workload, then oldest assignment, then stable ID", () => {
  const officers = [{ _id: "b", lastAssignedAt: "2026-01-02" }, { _id: "a", lastAssignedAt: null }, { _id: "c", lastAssignedAt: "2026-01-01" }];
  assert.equal(rankOfficers(officers, new Map([["a", 3], ["b", 1], ["c", 1]]))[0]._id, "c");
  assert.equal(rankOfficers(officers, new Map())[0]._id, "a");
  assert.equal(rankOfficers([{ _id: "b" }, { _id: "a" }], new Map())[0]._id, "a");
});

test("routing permissions preserve legacy queues and reject unauthorized/inactive officers", () => {
  const officer = { id: "one", role: "officer", departmentCode: "DJB" };
  const legacy = { assignedDepartment: { code: "DJB" } };
  assert.equal(canManageIssue(officer, legacy), true);
  assert.equal(canManageIssue({ ...officer, isActive: false }, legacy), false);
  assert.equal(canManageIssue({ ...officer, role: "citizen" }, legacy), false);
  assert.equal(canManageIssue(officer, { ...legacy, assignedOfficerId: "two", routing: { state: "assigned" } }), false);
  assert.equal(canManageIssue(officer, { ...legacy, routing: { state: "manual_review" } }), false);
  assert.equal(canManageIssue({ role: "admin" }, legacy), true);
});

test("only administrators receive classification scores and internal audit snapshots", () => {
  const issue = { _id: "test", routing: { state: "manual_review", confidence: 0.4, explanation: "internal" }, timeline: [{ status: "submitted", remarks: "Awaiting administrative review.", routing: { explanation: "internal" } }] };
  const publicIssue = presentIssue(issue);
  assert.deepEqual(publicIssue.routing, { state: "manual_review" });
  assert.equal(publicIssue.timeline[0].routing, undefined);
  assert.equal(presentIssue(issue, { role: "admin" }).routing.confidence, 0.4);
  assert.equal(issue.routing.confidence, 0.4); // Serialization does not mutate stored data.
});

test("schemas accept legacy documents and validate jurisdiction geometry", async () => {
  const legacy = new Issue({ title: "Old complaint", description: "Existing description", category: "water", location: { address: "A", area: "B", city: "C" } });
  await legacy.validate();
  assert.equal(legacy.routing, undefined);
  legacy.description = "x".repeat(10001); // New form limits must not invalidate old records.
  await legacy.validate();
  const department = new Department({ name: "Water", code: "DJB", jurisdictions: [{ code: "W1", name: "Ward", boundary: { type: "Polygon", coordinates: [[[80, 26], [81, 26], [81, 27], [80, 26]]] } }] });
  await department.validate();
  department.jurisdictions[0].boundary.coordinates[0][0][1] = 100;
  department.markModified("jurisdictions");
  await assert.rejects(department.validate());
});
