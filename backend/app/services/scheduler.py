"""APScheduler background medication reminder scheduling service."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.database import SessionLocal
from app.models import Medication, MedicationReminder
from app.services.audit import create_notification

logger = logging.getLogger("medimemory.scheduler")

_scheduler: BackgroundScheduler | None = None


def get_scheduler() -> BackgroundScheduler:
    global _scheduler
    if _scheduler is None:
        _scheduler = BackgroundScheduler()
    return _scheduler


def _trigger_reminder_job(reminder_id: str) -> None:
    """Execute inside APScheduler worker: create in-app notification for the reminder's owner."""
    db = SessionLocal()
    try:
        reminder = db.query(MedicationReminder).filter(MedicationReminder.id == reminder_id).first()
        if not reminder or not reminder.enabled:
            return
        med = db.query(Medication).filter(Medication.id == reminder.medication_id).first()
        if not med or med.status != "Active":
            return

        notif = create_notification(
            db,
            user_id=reminder.user_id,
            title=f"Medication Reminder: {med.medication_name}",
            message=f"Scheduled {reminder.schedule} reminder ({reminder.reminder_time}) for {med.medication_name} ({med.dosage}).",
            notification_type="medication_reminder",
            related_entity_type="medication",
            related_entity_id=med.id,
            send_whatsapp=True,
            send_email=True,
        )
        channels = ["In-app"]
        if notif.email_status == "sent":
            channels.append("Email sent")
        elif notif.email_status == "not_configured":
            channels.append("Email not configured")
        elif notif.email_status == "failed":
            channels.append("Email failed")

        if notif.whatsapp_status == "sent":
            channels.append("WhatsApp sent")

        reminder.last_notification_status = " + ".join(channels)
        reminder.last_triggered_at = datetime.now(timezone.utc)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Failed to trigger reminder %s: %s", reminder_id, exc)
    finally:
        db.close()


def _build_cron_trigger(reminder_time: str, schedule: str) -> CronTrigger:
    hour_str, minute_str = reminder_time.split(":")
    hour = int(hour_str)
    minute = int(minute_str)
    if schedule == "weekdays":
        return CronTrigger(day_of_week="mon-fri", hour=hour, minute=minute)
    if schedule == "weekly":
        return CronTrigger(day_of_week="mon", hour=hour, minute=minute)
    return CronTrigger(hour=hour, minute=minute)


def schedule_or_update_reminder(reminder: MedicationReminder) -> None:
    """Register or replace an APScheduler job for a reminder without duplicating jobs."""
    sched = get_scheduler()
    job_id = f"reminder_{reminder.id}"
    if not reminder.enabled:
        remove_reminder_job(reminder.id)
        return
    trigger = _build_cron_trigger(reminder.reminder_time, reminder.schedule)
    sched.add_job(
        _trigger_reminder_job,
        trigger=trigger,
        id=job_id,
        args=[reminder.id],
        replace_existing=True,
    )


def remove_reminder_job(reminder_id: str) -> None:
    """Remove an existing reminder job if scheduled."""
    sched = get_scheduler()
    job_id = f"reminder_{reminder_id}"
    if sched.get_job(job_id) is not None:
        sched.remove_job(job_id)


def start_scheduler() -> None:
    """Start APScheduler and reload all enabled reminders from the database."""
    sched = get_scheduler()
    if not sched.running:
        sched.start()
    db = SessionLocal()
    try:
        active_reminders = (
            db.query(MedicationReminder)
            .join(Medication, MedicationReminder.medication_id == Medication.id)
            .filter(MedicationReminder.enabled.is_(True), Medication.status == "Active")
            .all()
        )
        for rem in active_reminders:
            schedule_or_update_reminder(rem)
        logger.info("Synchronized %d active medication reminder job(s).", len(active_reminders))
    finally:
        db.close()


def shutdown_scheduler() -> None:
    global _scheduler
    if _scheduler is not None and _scheduler.running:
        _scheduler.shutdown(wait=False)
