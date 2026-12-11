const mongoose = require("mongoose");
const { scheduler } = require("../../config/escalation");
const { runEscalationCheck } = require("./index");

let timer = null;

const tick = async () => {
  try {
    const result = await runEscalationCheck();
    if (result.escalated || result.initialized || result.failed) {
      console.log(`⏰ Escalation check: ${result.escalated} escalated, ${result.initialized} deadlines initialised, ${result.failed} failed`);
    }
  } catch (error) {
    console.error("Escalation check failed:", error.message);
  }
};

// In-process scheduler for long-running servers. Serverless deployments (Vercel) do
// not keep timers alive and call GET /api/v1/escalations/cron instead. Running both,
// or several instances, is safe: each escalation is a conditional atomic update.
function startEscalationScheduler() {
  if (!scheduler.enabled || timer) return null;
  timer = setInterval(tick, scheduler.intervalMinutes * 60 * 1000);
  timer.unref();
  if (mongoose.connection.readyState === 1) tick();
  else mongoose.connection.once("connected", tick);
  console.log(`⏰ Escalation scheduler checking every ${scheduler.intervalMinutes} minute(s)`);
  return timer;
}

function stopEscalationScheduler() {
  if (timer) clearInterval(timer);
  timer = null;
  mongoose.connection.off("connected", tick);
}

module.exports = { startEscalationScheduler, stopEscalationScheduler };
