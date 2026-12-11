const Notification = require("../models/Notification");

// In-app delivery. Each notification carries a dedupeKey, so a retried or concurrent
// delivery of the same event is silently ignored by the unique index.
async function notify(notifications) {
  const unique = new Map();
  for (const notification of notifications) {
    if (!unique.has(notification.dedupeKey)) unique.set(notification.dedupeKey, notification);
  }
  if (!unique.size) return 0;
  try {
    const inserted = await Notification.insertMany([...unique.values()], { ordered: false });
    return inserted.length;
  } catch (error) {
    const writeErrors = error.writeErrors || [];
    if (error.code === 11000 || (writeErrors.length && writeErrors.every((entry) => (entry.code ?? entry.err?.code) === 11000))) {
      return error.insertedDocs?.length ?? 0;
    }
    // A failed notification must not undo or block the escalation it describes.
    console.error("Notification delivery failed:", error.message);
    return 0;
  }
}

const presentNotification = (notification) => ({
  id: String(notification._id),
  type: notification.type,
  title: notification.title,
  message: notification.message,
  issueId: notification.issueId ? String(notification.issueId) : null,
  data: notification.data || {},
  readAt: notification.readAt,
  createdAt: notification.createdAt,
});

module.exports = { notify, presentNotification };
