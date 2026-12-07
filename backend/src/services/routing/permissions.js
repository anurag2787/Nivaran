function canManageIssue(user, issue) {
  if (!user || user.isActive === false) return false;
  if (user.role === "admin") return true;
  if (user.role !== "officer") return false;
  const officerId = issue.assignedOfficerId || issue.assignedOfficer?.id;
  if (officerId) return String(officerId) === String(user.id || user._id) && issue.assignedDepartment?.code === user.departmentCode;
  // Preserve department queues for pre-routing complaints only.
  return !issue.routing && issue.assignedDepartment?.code === user.departmentCode;
}

function presentIssue(issue, user) {
  const result = issue.toObject ? issue.toObject() : { ...issue };
  result.id = String(result._id || result.id);
  if (user?.role !== "admin") {
    if (result.routing) result.routing = { state: result.routing.state };
    result.timeline = result.timeline?.map(({ routing, ...event }) => event);
  }
  return result;
}

module.exports = { canManageIssue, presentIssue };
