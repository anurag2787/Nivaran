// After an escalation the new authority (supervisor or department head) answers for
// the complaint, so they may manage it alongside the assigned officer.
function isEscalationAuthority(user, issue) {
  const authorityId = issue.escalation?.level > 0 ? issue.escalation.currentAuthority?.userId : null;
  return Boolean(authorityId) && String(authorityId) === String(user.id || user._id);
}

function canManageIssue(user, issue) {
  if (!user || user.isActive === false) return false;
  if (user.role === "admin") return true;
  if (user.role !== "officer") return false;
  if (isEscalationAuthority(user, issue)) return true;
  const officerId = issue.assignedOfficerId || issue.assignedOfficer?.id;
  if (officerId) return String(officerId) === String(user.id || user._id) && issue.assignedDepartment?.code === user.departmentCode;
  // Preserve department queues for pre-routing complaints only.
  return !issue.routing && issue.assignedDepartment?.code === user.departmentCode;
}

// Citizens and the public see who the complaint is with by role, never by name or ID.
const publicAuthority = (authority) => authority && { level: authority.level, key: authority.key, label: authority.label };

function presentEscalation(escalation, full) {
  if (!escalation || full) return escalation;
  const { level, levelKey, startedAt, deadlineHours, dueAt, lastEscalatedAt, currentAuthority, history = [] } = escalation;
  return { level, levelKey, startedAt, deadlineHours, dueAt, lastEscalatedAt, currentAuthority: publicAuthority(currentAuthority),
    history: history.map(({ fromLevel, toLevel, previousAuthority, currentAuthority: to, reason, missedDueAt, nextDueAt, escalatedAt }) => ({
      fromLevel, toLevel, previousAuthority: publicAuthority(previousAuthority), currentAuthority: publicAuthority(to), reason, missedDueAt, nextDueAt, escalatedAt })) };
}

function presentIssue(issue, user) {
  const result = issue.toObject ? issue.toObject() : { ...issue };
  result.id = String(result._id || result.id);
  if (user?.role !== "admin") {
    if (result.routing) result.routing = { state: result.routing.state };
    result.timeline = result.timeline?.map(({ routing, ...event }) => event);
  }
  if (result.escalation) result.escalation = presentEscalation(result.escalation, canManageIssue(user, issue));
  return result;
}

module.exports = { canManageIssue, isEscalationAuthority, presentIssue, presentEscalation };
