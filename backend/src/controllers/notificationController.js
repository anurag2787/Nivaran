const mongoose = require("mongoose");
const Notification = require("../models/Notification");
const { presentNotification } = require("../services/notifications");
const { sendSuccess, sendError } = require("../utils/response");

// Demo (mock-token) accounts have no database identity and therefore no notifications.
const storedUserId = (user) => (mongoose.isValidObjectId(user?.id) ? user.id : null);

const listNotifications = async (req, res, next) => {
  try {
    const recipientId = storedUserId(req.user);
    if (!recipientId) return sendSuccess(res, "Notifications fetched", { notifications: [], unreadCount: 0 });
    const filter = { recipientId, ...(req.query.unread === "true" ? { readAt: null } : {}) };
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 30, 1), 100);
    const [notifications, unreadCount] = await Promise.all([
      Notification.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
      Notification.countDocuments({ recipientId, readAt: null }),
    ]);
    return sendSuccess(res, "Notifications fetched", { notifications: notifications.map(presentNotification), unreadCount });
  } catch (error) { next(error); }
};

const markNotificationRead = async (req, res, next) => {
  try {
    const recipientId = storedUserId(req.user);
    if (!recipientId || !mongoose.isValidObjectId(req.params.id)) return sendError(res, "Notification not found", [], 404);
    // Keep the first read time when the notification was already read.
    const notification = await Notification.findOneAndUpdate({ _id: req.params.id, recipientId, readAt: null },
      { $set: { readAt: new Date() } }, { returnDocument: "after" }).lean() ||
      await Notification.findOne({ _id: req.params.id, recipientId }).lean();
    if (!notification) return sendError(res, "Notification not found", [], 404);
    return sendSuccess(res, "Notification marked as read", { notification: presentNotification(notification) });
  } catch (error) { next(error); }
};

const markAllNotificationsRead = async (req, res, next) => {
  try {
    const recipientId = storedUserId(req.user);
    if (!recipientId) return sendSuccess(res, "Notifications marked as read", { updated: 0 });
    const result = await Notification.updateMany({ recipientId, readAt: null }, { $set: { readAt: new Date() } });
    return sendSuccess(res, "Notifications marked as read", { updated: result.modifiedCount });
  } catch (error) { next(error); }
};

module.exports = { listNotifications, markNotificationRead, markAllNotificationsRead };
