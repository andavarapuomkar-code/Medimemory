"""APScheduler background medication reminder scheduling service."""

from __future__ import annotations

import logging
import os
from datetime import datetime, timedelta, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import Medication, MedicationReminder, Notification
from app.services.audit import create_notification

logger = logging.getLogger("medimemory.scheduler")

_scheduler: BackgroundScheduler | None = None


def get_scheduler() -> BackgroundScheduler:
    global _scheduler
    if _scheduler is None:
        _scheduler = BackgroundScheduler()
    return _scheduler


def execute_reminder_delivery(
    db: Session,
    reminder: MedicationReminder,
    med: Medication,
) -> Notification:
    """Create in-app notification and dispatch email/WhatsApp for a medication reminder."""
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
    return notif


def _is_reminder_due(reminder: MedicationReminder, now_utc: datetime) -> bool:
    """Determine if a reminder's scheduled local time has arrived today without duplicate sends."""
    offset = timedelta(minutes=int(reminder.timezone_offset_minutes or 0))
    local_now = now_utc + offset

    if reminder.schedule == "weekdays" and local_now.weekday() >= 5:
        return False
    if reminder.schedule == "weekly":
        created_utc = reminder.created_at or now_utc
        if created_utc.tzinfo is None:
            created_utc = created_utc.replace(tzinfo=timezone.utc)
        target_weekday = (created_utc + offset).weekday()
        if local_now.weekday() != target_weekday:
            return False

    if local_now.strftime("%H:%M") < reminder.reminder_time:
        return False

    if reminder.last_triggered_at is not None:
        last_utc = reminder.last_triggered_at
        if last_utc.tzinfo is None:
            last_utc = last_utc.replace(tzinfo=timezone.utc)
        if (last_utc + offset).date() >= local_now.date():
            return False

    # Avoid firing past-due reminders created later in the day unless created within 2 minutes of target
    if reminder.last_triggered_at is None and reminder.created_at is not None:
        created_utc = reminder.created_at
        if created_utc.tzinfo is None:
            created_utc = created_utc.replace(tzinfo=timezone.utc)
        created_local = created_utc + offset
        if created_local.date() == local_now.date():
            created_hhmm = created_local.strftime("%H:%M")
            if created_hhmm > reminder.reminder_time:
                return False

    return True


def process_due_reminders(db: Session, user_id: str | None = None) -> int:
    """Check enabled reminders and deliver any due notifications (serverless-safe sweep)."""
    now_utc = datetime.now(timezone.utc)
    query = (
        db.query(MedicationReminder, Medication)
        .join(Medication, MedicationReminder.medication_id == Medication.id)
        .filter(MedicationReminder.enabled.is_(True), Medication.status == "Active")
    )
    if user_id:
        query = query.filter(MedicationReminder.user_id == user_id)

    triggered = 0
    for rem, med in query.all():
        if _is_reminder_due(rem, now_utc):
            execute_reminder_delivery(db, rem, med)
            triggered += 1

    if triggered > 0:
        db.commit()
    return triggered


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

        execute_reminder_delivery(db, reminder, med)
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Failed to trigger reminder %s: %s", reminder_id, exc)
    finally:
        db.close()


def _build_cron_trigger(reminder_time: str, schedule: str, offset_minutes: int = 0) -> CronTrigger:
    hour_str, minute_str = reminder_time.split(":")
    total_minutes = (int(hour_str) * 60 + int(minute_str) - int(offset_minutes or 0)) % (24 * 60)
    hour, minute = divmod(total_minutes, 60)
    if schedule == "weekdays":
        return CronTrigger(day_of_week="mon-fri", hour=hour, minute=minute, timezone=timezone.utc)
    if schedule == "weekly":
        return CronTrigger(day_of_week="mon", hour=hour, minute=minute, timezone=timezone.utc)
    return CronTrigger(hour=hour, minute=minute, timezone=timezone.utc)


def schedule_or_update_reminder(reminder: MedicationReminder) -> None:
    """Register or replace an APScheduler job when running in a persistent server process."""
    if os.getenv("VERCEL"):
        return
    sched = get_scheduler()
    job_id = f"reminder_{reminder.id}"
    if not reminder.enabled:
        remove_reminder_job(reminder.id)
        return
    trigger = _build_cron_trigger(
        reminder.reminder_time,
        reminder.schedule,
        getattr(reminder, "timezone_offset_minutes", 0),
    )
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
