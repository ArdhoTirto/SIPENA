from sqlalchemy.orm import Session

from ..models import AuditLog, User


def log(db: Session, user: User | None, action: str, entity: str,
        entity_id: str | int | None = None, detail: str | None = None) -> None:
    """Catat aktivitas penting. Commit dilakukan oleh pemanggil."""
    db.add(AuditLog(user_id=user.id if user else None, action=action, entity=entity,
                    entity_id=str(entity_id) if entity_id is not None else None, detail=detail))
