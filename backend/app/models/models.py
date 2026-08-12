from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional

from sqlalchemy.orm import validates, relationship
from sqlmodel import Field, SQLModel
from enum import Enum
from sqlalchemy import (
    BigInteger, Boolean, Column, DateTime, Enum as SAEnum,
    ForeignKey, Integer, String, Text, CheckConstraint, Index, JSON, UniqueConstraint
)


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class UserRole(str, Enum):
    USER      = "user"
    TECHNICIAN = "technician"
    SUPERVISOR = "supervisor"
    ADMIN     = "admin"
    SUPERUSER = "superuser"


class Apiculteur(SQLModel, table=True):
    __tablename__ = "apiculteur"

    id                 : Optional[int]  = Field(default=None, primary_key=True)
    company_name       : str
    email              : Optional[str]  = Field(default=None, index=True)
    phone              : Optional[str]  = Field(default=None)
    region             : Optional[str]  = Field(default=None)
    city               : Optional[str]  = Field(default=None)
    address            : Optional[str]  = Field(default=None)
    apiary_locations   : list[str]      = Field(default_factory=list, sa_column=Column(JSON))
    profile_picture_id : Optional[int]  = Field(default=None, foreign_key="picture.id")
    profile_photo_url  : Optional[str]  = Field(default=None)
    is_active          : bool           = Field(default=True)
    created_at         : datetime       = Field(default_factory=_utcnow, index=True)


class Picture(SQLModel, table=True):
    __tablename__ = "picture"

    id             : Optional[int] = Field(default=None, primary_key=True)
    filename       : str
    original_name  : Optional[str] = Field(default=None)
    content_type   : Optional[str] = Field(default=None)
    size_bytes     : int           = Field(default=0)
    storage_path   : str
    public_url     : str
    uploaded_by_id : Optional[int] = Field(default=None, foreign_key="user.id")
    created_at     : datetime      = Field(default_factory=_utcnow, index=True)


class User(SQLModel, table=True):
    """
    superuser  → apiculteur_id must be NULL
    admin/user → apiculteur_id must NOT be NULL
    Enforced at DB level via CHECK constraint.
    """
    __tablename__ = "user"

    id              : Optional[int]  = Field(default=None, primary_key=True)
    email           : str            = Field(unique=True, index=True)
    hashed_password : str
    role            : UserRole       = Field(default=UserRole.USER)
    full_name : Optional[str] = Field(default=None)
    phone     : Optional[str] = Field(default=None)
    location  : Optional[str] = Field(default=None)
    is_pending : bool = Field(default=False)
    profile_picture_id : Optional[int] = Field(default=None, foreign_key="picture.id")
    profile_photo_url  : Optional[str] = Field(default=None)
    login_count : int = Field(default=0)
    last_login_at : Optional[datetime] = Field(default=None, index=True)
    apiculteur_id   : Optional[int]  = Field(
        default=None,
        foreign_key="apiculteur.id",
        index=True,
    )
    created_at      : datetime       = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        CheckConstraint(
            # Pending users are approved later, when a superuser assigns an apiculteur.
            "(role = 'SUPERUSER'::userrole AND apiculteur_id IS NULL) OR "
            "(role != 'SUPERUSER'::userrole AND (is_pending OR apiculteur_id IS NOT NULL))",
            name="ck_user_role_apiculteur",
        ),
    )

class PasswordResetToken(SQLModel, table=True):
    __tablename__ = "password_reset_token"

    id         : Optional[int]      = Field(default=None, primary_key=True)
    user_id    : int                = Field(foreign_key="user.id", index=True)
    token_hash : str                = Field(
        sa_column=Column(String(64), unique=True, index=True, nullable=False)
    )
    expires_at : datetime           = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False, index=True)
    )
    used_at    : Optional[datetime] = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True),
    )
    created_at : datetime           = Field(
        default_factory=_utcnow,
        sa_column=Column(DateTime(timezone=True), nullable=False, index=True),
    )


class Hive(SQLModel, table=True):
    """
    Every active hive must belong to an apiculteur.
    Soft-deleted hives (deleted_at IS NOT NULL) are excluded from normal queries.
    """
    __tablename__ = "hive"

    id            : Optional[int]      = Field(default=None, primary_key=True)
    name          : str                = Field(index=True)
    location_name : Optional[str]      = Field(default=None)
    apiculteur_id : Optional[int]      = Field(
        default=None,
        foreign_key="apiculteur.id",
        index=True,
    )
    threshold_profile_id : Optional[int] = Field(
        default=None,
        foreign_key="threshold_profile.id",
        index=True,
    )
    operational_profile_id : Optional[int] = Field(
        default=None,
        foreign_key="operational_profile.id",
        index=True,
    )
    is_active     : bool               = Field(default=True)
    created_at    : datetime           = Field(default_factory=_utcnow, index=True)
    deleted_at    : Optional[datetime] = Field(default=None)

    __table_args__ = (
        CheckConstraint(
            "deleted_at IS NOT NULL OR apiculteur_id IS NOT NULL",
            name="ck_hive_active_needs_apiculteur",
        ),
        Index(
            "ix_hive_apiculteur_active",
            "apiculteur_id",
            postgresql_where="deleted_at IS NULL",
        ),
    )

    @validates("apiculteur_id", "deleted_at")
    def validate_active_hive_has_apiculteur(self, key, value):
        deleted_at    = value if key == "deleted_at"    else getattr(self, "deleted_at", None)
        apiculteur_id = value if key == "apiculteur_id" else getattr(self, "apiculteur_id", None)

        if deleted_at is None and apiculteur_id is None and key == "apiculteur_id":
            raise ValueError("Une ruche active doit appartenir à un apiculteur")

        return value


class Device(SQLModel, table=True):
    __tablename__ = "device"

    id                : Optional[int]      = Field(default=None, primary_key=True)
    dev_eui           : str                = Field(index=True, unique=True)
    hive_id           : Optional[int]      = Field(default=None, foreign_key="hive.id", index=True)
    status            : str                = Field(default="unknown", index=True)
    last_seen_at      : Optional[datetime] = Field(default=None, index=True)
    created_at        : datetime           = Field(default_factory=_utcnow, index=True)


class OperationalProfile(SQLModel, table=True):
    """Versioned operational policy assigned to a hive before state evaluation."""

    __tablename__ = "operational_profile"

    id             : Optional[int] = Field(default=None, primary_key=True)
    name           : str           = Field(index=True)
    version        : str           = Field(index=True)
    is_active      : bool          = Field(default=True, index=True)
    configuration  : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at     : datetime      = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        UniqueConstraint("name", "version", name="uq_operational_profile_name_version"),
    )


class OperationalTwin(SQLModel, table=True):
    """Reliable current operational state projected for one hive."""

    __tablename__ = "operational_twin"

    id                    : Optional[int] = Field(default=None, primary_key=True)
    hive_id               : int           = Field(foreign_key="hive.id", unique=True, index=True)
    device_id             : int           = Field(foreign_key="device.id", index=True)
    operational_profile_id: int           = Field(foreign_key="operational_profile.id", index=True)
    global_severity       : str           = Field(default="NORMAL", index=True)
    policy_version        : str           = Field(default="operational-policy-v1")
    last_source_event_id  : Optional[str] = Field(default=None, index=True)
    last_boot_id          : Optional[str] = Field(default=None)
    last_sequence_number  : Optional[int] = Field(default=None)
    last_observed_at      : Optional[datetime] = Field(default=None, index=True)
    last_projected_at     : Optional[datetime] = Field(default=None, index=True)
    revision              : int           = Field(default=0)
    created_at            : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at            : datetime      = Field(default_factory=_utcnow, index=True)


class OperationalTwinSignal(SQLModel, table=True):
    """Current safe interpretation of one operational signal in a Twin."""

    __tablename__ = "operational_twin_signal"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    twin_id            : int           = Field(foreign_key="operational_twin.id", index=True)
    signal_type        : str           = Field(index=True)
    current_state      : str           = Field(index=True)
    acquisition_status : str           = Field(index=True)
    admissible         : bool          = Field(default=False)
    local_state        : str           = Field(index=True)
    local_severity     : str           = Field(index=True)
    last_source_event_id: Optional[str] = Field(default=None, index=True)
    last_observed_at   : datetime      = Field(index=True)
    last_changed_at    : datetime      = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        UniqueConstraint("twin_id", "signal_type", name="uq_operational_twin_signal_type"),
    )


class OperationalTwinEvent(SQLModel, table=True):
    """Immutable business event emitted for one meaningful operational change."""

    __tablename__ = "operational_twin_event"

    id               : Optional[int] = Field(default=None, primary_key=True)
    twin_id          : int           = Field(foreign_key="operational_twin.id", index=True)
    device_id        : int           = Field(foreign_key="device.id", index=True)
    projection_id    : str           = Field(index=True)
    event_type       : str           = Field(index=True)
    signal_type      : Optional[str] = Field(default=None, index=True)
    previous_value   : Optional[str] = Field(default=None)
    new_value        : Optional[str] = Field(default=None)
    severity         : str           = Field(index=True)
    reason_codes     : list[str]     = Field(default_factory=list, sa_column=Column(JSON))
    source_event_id  : str           = Field(index=True)
    boot_id          : str
    sequence_number  : int
    observed_at      : datetime      = Field(index=True)
    projected_at     : datetime      = Field(default_factory=_utcnow, index=True)
    policy_version   : str


class OperationalTwinAnnotation(SQLModel, table=True):
    """Human annotation attached to a projected hive without changing its state."""

    __tablename__ = "operational_twin_annotation"

    id         : Optional[int] = Field(default=None, primary_key=True)
    hive_id    : int           = Field(foreign_key="hive.id", index=True)
    author_id  : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    author     : str
    category   : str           = Field(default="OBSERVATION", index=True)
    text       : str           = Field(sa_column=Column(Text, nullable=False))
    visibility : str           = Field(default="APICULTEUR_TECHNICIEN", index=True)
    status     : str           = Field(default="OUVERTE", index=True)
    created_at : datetime      = Field(default_factory=_utcnow, index=True)

class HiveContextMessage(SQLModel, table=True):
    """Human exchange attached to one hive, with immutable context snapshots."""

    __tablename__ = "hive_context_message"

    id         : Optional[int] = Field(default=None, primary_key=True)
    hive_id    : int           = Field(foreign_key="hive.id", index=True)
    author_id  : int           = Field(foreign_key="user.id", index=True)
    body       : str           = Field(
        default="",
        sa_column=Column(Text, nullable=False),
    )
    contexts   : list[dict]    = Field(
        default_factory=list,
        sa_column=Column(JSON, nullable=False),
    )
    created_at : datetime      = Field(default_factory=_utcnow, index=True)
    
class TechnicianIntervention(SQLModel, table=True):
    """A field intervention assigned to one technician for one operational hive."""

    __tablename__ = "technician_intervention"

    id                 : Optional[int]      = Field(default=None, primary_key=True)
    reference          : str                = Field(unique=True, index=True)
    hive_id            : int                = Field(foreign_key="hive.id", index=True)
    technician_id      : int                = Field(foreign_key="user.id", index=True)
    supervisor_id      : Optional[int]      = Field(default=None, foreign_key="user.id", index=True)
    source_event_id    : Optional[str]      = Field(default=None, index=True)
    incident_code      : str                = Field(index=True)
    title              : str
    summary            : str                = Field(sa_column=Column(Text, nullable=False))
    instruction        : Optional[str]      = Field(default=None, sa_column=Column(Text, nullable=True))
    priority           : str                = Field(default="MEDIUM", index=True)
    status             : str                = Field(default="ASSIGNED", index=True)
    due_at             : Optional[datetime] = Field(default=None, index=True)
    accepted_at        : Optional[datetime] = Field(default=None, index=True)
    started_at         : Optional[datetime] = Field(default=None, index=True)
    reported_at        : Optional[datetime] = Field(default=None, index=True)
    diagnosis          : Optional[str]      = Field(default=None, sa_column=Column(Text, nullable=True))
    action_taken       : Optional[str]      = Field(default=None, sa_column=Column(Text, nullable=True))
    blockage_reason    : Optional[str]      = Field(default=None, sa_column=Column(Text, nullable=True))
    report             : Optional[str]      = Field(default=None, sa_column=Column(Text, nullable=True))
    created_at         : datetime           = Field(default_factory=_utcnow, index=True)
    updated_at         : datetime           = Field(default_factory=_utcnow, index=True)


class TechnicianInterventionUpdate(SQLModel, table=True):
    """Append-only history of a technician intervention transition or field update."""

    __tablename__ = "technician_intervention_update"

    id              : Optional[int] = Field(default=None, primary_key=True)
    intervention_id : int           = Field(foreign_key="technician_intervention.id", index=True)
    author_id       : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    author_name     : str
    event_type      : str           = Field(index=True)
    previous_status : Optional[str] = Field(default=None, index=True)
    next_status     : Optional[str] = Field(default=None, index=True)
    message         : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_at      : datetime      = Field(default_factory=_utcnow, index=True)


class TechnicianInterventionMessage(SQLModel, table=True):
    """Conversation scoped to an intervention, separate from end-user support."""

    __tablename__ = "technician_intervention_message"

    id              : Optional[int] = Field(default=None, primary_key=True)
    intervention_id : int           = Field(foreign_key="technician_intervention.id", index=True)
    sender_id       : int           = Field(foreign_key="user.id", index=True)
    sender_name     : str
    sender_role     : str           = Field(index=True)
    content         : str           = Field(sa_column=Column(Text, nullable=False))
    created_at      : datetime      = Field(default_factory=_utcnow, index=True)


class OperationalAnomaly(SQLModel, table=True):
    """A human-qualifiable operational abnormality, backed by a Twin event."""

    __tablename__ = "operational_anomaly"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    code               : str           = Field(unique=True, index=True)
    hive_id            : int           = Field(foreign_key="hive.id", index=True)
    twin_event_id      : Optional[int] = Field(default=None, foreign_key="operational_twin_event.id", index=True)
    source_event_id    : Optional[str] = Field(default=None, index=True)
    signal_type        : Optional[str] = Field(default=None, index=True)
    observed_value     : Optional[str] = Field(default=None)
    observed_at        : Optional[datetime] = Field(default=None, index=True)
    severity           : str           = Field(default="WARNING", index=True)
    reason_code        : str           = Field(default="OPERATIONAL_ANOMALY", index=True)
    policy_version     : Optional[str] = Field(default=None)
    status             : str           = Field(default="DETECTED", index=True)
    qualification_note : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    false_positive_reason: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    qualified_by_id    : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    qualified_at       : Optional[datetime] = Field(default=None, index=True)
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at         : datetime      = Field(default_factory=_utcnow, index=True)


class OperationalIncident(SQLModel, table=True):
    """Supervisor-owned incident coordinating human remediation of anomalies."""

    __tablename__ = "operational_incident"

    id                    : Optional[int] = Field(default=None, primary_key=True)
    reference             : str           = Field(unique=True, index=True)
    hive_id               : int           = Field(foreign_key="hive.id", index=True)
    primary_anomaly_id    : Optional[int] = Field(default=None, foreign_key="operational_anomaly.id", index=True)
    supervisor_id         : int           = Field(foreign_key="user.id", index=True)
    title                 : str
    priority              : str           = Field(default="MEDIUM", index=True)
    instructions          : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    status                : str           = Field(default="OPEN", index=True)
    cause_treated         : bool          = Field(default=False)
    operational_return    : str           = Field(default="PENDING", index=True)
    version               : int           = Field(default=1)
    closed_at             : Optional[datetime] = Field(default=None, index=True)
    created_at            : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at            : datetime      = Field(default_factory=_utcnow, index=True)


class LocalVerificationRequest(SQLModel, table=True):
    """A physical check requested from the farmer; never a Twin command."""

    __tablename__ = "local_verification_request"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    reference          : str           = Field(unique=True, index=True)
    incident_id        : int           = Field(foreign_key="operational_incident.id", index=True)
    hive_id            : int           = Field(foreign_key="hive.id", index=True)
    anomaly_id         : Optional[int] = Field(default=None, foreign_key="operational_anomaly.id", index=True)
    requested_by_id    : int           = Field(foreign_key="user.id", index=True)
    assigned_farmer_id : int           = Field(foreign_key="user.id", index=True)
    reason             : str           = Field(sa_column=Column(Text, nullable=False))
    instructions       : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    priority           : str           = Field(default="MEDIUM", index=True)
    status             : str           = Field(default="REQUESTED", index=True)
    due_at             : Optional[datetime] = Field(default=None, index=True)
    acknowledged_at    : Optional[datetime] = Field(default=None, index=True)
    declared_at        : Optional[datetime] = Field(default=None, index=True)
    reviewed_at        : Optional[datetime] = Field(default=None, index=True)
    operational_return : str           = Field(default="PENDING", index=True)
    version            : int           = Field(default=1)
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at         : datetime      = Field(default_factory=_utcnow, index=True)


class LocalVerificationItem(SQLModel, table=True):
    __tablename__ = "local_verification_item"

    id             : Optional[int] = Field(default=None, primary_key=True)
    request_id     : int           = Field(foreign_key="local_verification_request.id", index=True)
    code           : str           = Field(index=True)
    label          : str
    instruction    : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    required       : bool          = Field(default=True)
    display_order  : int           = Field(default=0)


class LocalVerificationDeclaration(SQLModel, table=True):
    """Immutable human proof declared by the farmer after acknowledgement."""

    __tablename__ = "local_verification_declaration"

    id              : Optional[int] = Field(default=None, primary_key=True)
    request_id      : int           = Field(foreign_key="local_verification_request.id", unique=True, index=True)
    declared_by_id  : int           = Field(foreign_key="user.id", index=True)
    overall_result  : str           = Field(index=True)
    general_note    : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    verified_at     : datetime      = Field(index=True)
    declared_at     : datetime      = Field(default_factory=_utcnow, index=True)


class LocalVerificationItemResponse(SQLModel, table=True):
    __tablename__ = "local_verification_item_response"

    id              : Optional[int] = Field(default=None, primary_key=True)
    declaration_id  : int           = Field(foreign_key="local_verification_declaration.id", index=True)
    item_id         : int           = Field(foreign_key="local_verification_item.id", index=True)
    outcome         : str           = Field(index=True)
    comment         : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))


class CoordinationConversation(SQLModel, table=True):
    """Context-bound supervisor/farmer conversation; never a generic public chat."""

    __tablename__ = "coordination_conversation"

    id                       : Optional[int] = Field(default=None, primary_key=True)
    reference                : str           = Field(unique=True, index=True)
    hive_id                  : int           = Field(foreign_key="hive.id", index=True)
    incident_id              : Optional[int] = Field(default=None, foreign_key="operational_incident.id", index=True)
    anomaly_id               : Optional[int] = Field(default=None, foreign_key="operational_anomaly.id", index=True)
    verification_request_id  : Optional[int] = Field(default=None, foreign_key="local_verification_request.id", index=True)
    supervisor_id            : int           = Field(foreign_key="user.id", index=True)
    farmer_id                : int           = Field(foreign_key="user.id", index=True)
    signal_type              : Optional[str] = Field(default=None, index=True)
    title                    : str
    status                   : str           = Field(default="OPEN", index=True)
    last_message_at          : datetime      = Field(default_factory=_utcnow, index=True)
    created_at               : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at               : datetime      = Field(default_factory=_utcnow, index=True)


class CoordinationMessage(SQLModel, table=True):
    """Append-only message or system event attached to a coordination conversation."""

    __tablename__ = "coordination_message"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    conversation_id    : int           = Field(foreign_key="coordination_conversation.id", index=True)
    sender_id          : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    kind               : str           = Field(default="USER", index=True)
    body               : str           = Field(sa_column=Column(Text, nullable=False))
    attachment_type    : Optional[str] = Field(default=None)
    attachment_url     : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    client_message_id  : Optional[str] = Field(default=None, index=True)
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        UniqueConstraint("conversation_id", "client_message_id", name="uq_coordination_message_client_id"),
    )


class CoordinationNotification(SQLModel, table=True):
    """Persistent, actionable notification generated by a coordination transition."""

    __tablename__ = "coordination_notification"

    id                : Optional[int] = Field(default=None, primary_key=True)
    recipient_id      : int           = Field(foreign_key="user.id", index=True)
    conversation_id   : Optional[int] = Field(default=None, foreign_key="coordination_conversation.id", index=True)
    incident_id       : Optional[int] = Field(default=None, foreign_key="operational_incident.id", index=True)
    verification_id   : Optional[int] = Field(default=None, foreign_key="local_verification_request.id", index=True)
    kind              : str           = Field(index=True)
    title             : str
    body              : str           = Field(sa_column=Column(Text, nullable=False))
    read_at           : Optional[datetime] = Field(default=None, index=True)
    created_at        : datetime      = Field(default_factory=_utcnow, index=True)


class OperationalIncidentHistory(SQLModel, table=True):
    """Append-only audit trail for coordination actions, not for Twin projection."""

    __tablename__ = "operational_incident_history"

    id           : Optional[int] = Field(default=None, primary_key=True)
    incident_id  : int           = Field(foreign_key="operational_incident.id", index=True)
    author_id    : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    event_type   : str           = Field(index=True)
    details      : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at   : datetime      = Field(default_factory=_utcnow, index=True)


class OperationalDecisionTrace(SQLModel, table=True):
    """Immutable proof of one local-table evaluation accepted for projection."""

    __tablename__ = "operational_decision_trace"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    twin_id            : int           = Field(foreign_key="operational_twin.id", index=True)
    hive_id            : int           = Field(foreign_key="hive.id", index=True)
    device_id          : int           = Field(foreign_key="device.id", index=True)
    source_event_id    : str           = Field(unique=True, index=True)
    boot_id            : str
    sequence_number    : int
    global_severity    : str           = Field(index=True)
    energy_state       : str
    energy_severity    : str
    position_state     : str
    position_severity  : str
    lid_state          : str
    lid_severity       : str
    primary_reasons    : list[str]     = Field(default_factory=list, sa_column=Column(JSON))
    policy_version     : str           = Field(index=True)
    observed_at        : datetime      = Field(index=True)
    evaluated_at       : datetime      = Field(default_factory=_utcnow, index=True)


class Measurement(SQLModel, table=True):
    """
    One row per sensor reading.  apiculteur_id is denormalized so access-control
    queries never need a join.

    weight_kg — optional load-cell reading in kilograms.  NULL when the hardware
    does not include a scale (older hive versions).
    """
    __tablename__ = "measurement"

    id            : Optional[int] = Field(default=None, primary_key=True)
    device_id     : int           = Field(foreign_key="device.id", index=True)
    apiculteur_id : Optional[int] = Field(
        default=None,
        foreign_key="apiculteur.id",
        index=True,
    )
    ts            : datetime      = Field(default_factory=_utcnow, index=True)

    temperature_c : Optional[float] = None
    humidity_pct  : Optional[float] = None
    sound_level   : Optional[int]   = None
    door_open     : Optional[bool]  = None
    weight_kg     : Optional[float] = None   # ← hive scale reading (NEW)

    gps_lat   : Optional[float] = None
    gps_lng   : Optional[float] = None
    hive_state : Optional[str] = None

    ai_confidence : Optional[float] = None
    battery_v : Optional[float] = None

    rssi : Optional[int]   = None
    snr  : Optional[float] = None

    __table_args__ = (
        # Composite index for the most common query:
        # "give me all measurements for apiculteur X in time range T"
        Index("ix_measurement_apiculteur_ts", "apiculteur_id", "ts"),
    )


class ProcessedEvent(SQLModel, table=True):
    """Technical idempotency record for an incoming external event."""

    __tablename__ = "processed_events"

    id                  : Optional[int] = Field(default=None, primary_key=True)
    identity_key        : str           = Field(unique=True)
    payload_hash        : str
    status              : str           = Field(default="pending", index=True)
    validation_decision : Optional[str] = Field(default=None)
    duplicate_count     : int           = Field(default=0)
    first_received_at   : datetime      = Field(default_factory=_utcnow, index=True)
    last_received_at    : datetime      = Field(default_factory=_utcnow)


class ProcessedOperationalEvent(SQLModel, table=True):
    """Idempotency reservation for one canonical operational observation."""

    __tablename__ = "processed_operational_events"

    id                   : Optional[int] = Field(default=None, primary_key=True)
    source_identity      : str           = Field(unique=True, index=True)
    observation_identity : str           = Field(unique=True, index=True)
    payload_hash         : str
    status               : str           = Field(default="pending", index=True)
    duplicate_count      : int           = Field(default=0)
    first_received_at    : datetime      = Field(default_factory=_utcnow, index=True)
    last_received_at     : datetime      = Field(default_factory=_utcnow)


class IngestionTrace(SQLModel, table=True):
    """One structured and immutable audit record for an ingestion attempt."""

    __tablename__ = "ingestion_trace"

    id                  : Optional[int] = Field(default=None, primary_key=True)
    public_id           : str           = Field(unique=True, index=True)
    correlation_id      : str           = Field(index=True)
    source              : str           = Field(index=True)
    ingestion_transport : str           = Field(default="unknown", index=True)
    source_event_id     : Optional[str] = Field(default=None, index=True)
    processed_event_id  : Optional[int] = Field(default=None, foreign_key="processed_events.id", index=True)
    validation_trace_id : Optional[int] = Field(default=None, foreign_key="validation_trace.id", index=True)
    device_id           : Optional[int] = Field(default=None, foreign_key="device.id", index=True)
    hive_id             : Optional[int] = Field(default=None, foreign_key="hive.id", index=True)
    measurement_id      : Optional[int] = Field(default=None, foreign_key="measurement.id", index=True)
    final_status        : str           = Field(index=True)
    validation_decision : Optional[str] = Field(default=None, index=True)
    started_at          : datetime      = Field(index=True)
    completed_at        : datetime      = Field(index=True)
    total_duration_ms   : float
    raw_envelope        : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    command_payload     : Optional[dict] = Field(default=None, sa_column=Column(JSON, nullable=True))
    final_details       : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at          : datetime      = Field(default_factory=_utcnow, index=True)


class IngestionTraceStep(SQLModel, table=True):
    """An observed or explicitly skipped stage within an IngestionTrace."""

    __tablename__ = "ingestion_trace_step"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    ingestion_trace_id : int           = Field(foreign_key="ingestion_trace.id", index=True)
    sequence           : int
    stage              : str           = Field(index=True)
    component          : str
    status             : str           = Field(index=True)
    started_at         : datetime
    completed_at       : datetime
    duration_ms        : float
    details            : dict          = Field(default_factory=dict, sa_column=Column(JSON))

    __table_args__ = (
        UniqueConstraint(
            "ingestion_trace_id",
            "sequence",
            name="uq_ingestion_trace_step_sequence",
        ),
    )


class ValidationRuleset(SQLModel, table=True):
    """Immutable validated configuration snapshot for deterministic rules."""

    __tablename__ = "validation_ruleset"

    id           : Optional[int] = Field(default=None, primary_key=True)
    version      : str           = Field(unique=True, index=True)
    status       : str           = Field(default="draft", index=True)
    checksum     : str           = Field(index=True)
    configuration: dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_by_id: Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    created_at   : datetime      = Field(default_factory=_utcnow, index=True)
    activated_at : Optional[datetime] = Field(default=None, index=True)


class ValidationTrace(SQLModel, table=True):
    """Auditable proof of the decision taken for one canonical command."""

    __tablename__ = "validation_trace"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    processed_event_id : Optional[int] = Field(default=None, foreign_key="processed_events.id", index=True)
    device_id          : Optional[int] = Field(default=None, foreign_key="device.id", index=True)
    hive_id            : Optional[int] = Field(default=None, foreign_key="hive.id", index=True)
    source             : str           = Field(default="unknown", index=True)
    ingestion_transport: str           = Field(default="unknown", index=True)
    processing_latency_ms: Optional[float] = Field(default=None)
    decision           : str           = Field(index=True)
    ruleset_version    : str
    ruleset_checksum   : Optional[str] = Field(default=None, index=True)
    score              : float
    idempotency_status : str           = Field(default="not_applicable", index=True)
    idempotency_warning: Optional[str] = Field(default=None)
    command_payload    : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    result_payload     : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)


class ObservationCandidate(SQLModel, table=True):
    """A plausible measurement that must not update the reliable Twin state."""

    __tablename__ = "observation_candidate"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    processed_event_id : Optional[int] = Field(default=None, foreign_key="processed_events.id", index=True)
    device_id          : int           = Field(foreign_key="device.id", index=True)
    hive_id            : int           = Field(foreign_key="hive.id", index=True)
    apiculteur_id      : Optional[int] = Field(default=None, foreign_key="apiculteur.id", index=True)
    observed_at        : datetime      = Field(index=True)
    command_payload    : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    validation_payload : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    review_status      : str           = Field(default="pending", index=True)
    reviewed_by_id     : Optional[int] = Field(default=None, foreign_key="user.id", index=True)
    review_note        : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    reviewed_at        : Optional[datetime] = Field(default=None, index=True)
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)


class CandidateReviewDecision(SQLModel, table=True):
    """Immutable proof of the human decision applied to one candidate."""

    __tablename__ = "candidate_review_decision"

    id                   : Optional[int] = Field(default=None, primary_key=True)
    candidate_id         : int           = Field(foreign_key="observation_candidate.id", unique=True, index=True)
    reviewer_id          : int           = Field(foreign_key="user.id", index=True)
    action               : str           = Field(index=True)
    reason_code          : str           = Field(index=True)
    note                 : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    measurement_id       : Optional[int] = Field(default=None, foreign_key="measurement.id", index=True)
    twin_id              : Optional[int] = Field(default=None, foreign_key="hive_twin.id", index=True)
    projection_status    : str           = Field(index=True)
    projected_fields     : list[str]     = Field(default_factory=list, sa_column=Column(JSON))
    twin_revision_before : Optional[int] = Field(default=None)
    twin_revision_after  : Optional[int] = Field(default=None)
    reviewed_at          : datetime      = Field(default_factory=_utcnow, index=True)


class TestCampaign(SQLModel, table=True):
    """Immutable summary imported from one real JUnit execution."""

    __tablename__ = "test_campaign"

    id                  : Optional[int] = Field(default=None, primary_key=True)
    public_id           : str           = Field(unique=True, index=True)
    status              : str           = Field(index=True)
    trigger_source      : str           = Field(default="local", index=True)
    branch              : Optional[str] = Field(default=None, index=True)
    commit_sha          : Optional[str] = Field(default=None, index=True)
    environment_label   : str           = Field(default="local", index=True)
    started_at          : datetime      = Field(index=True)
    finished_at         : datetime
    duration_seconds    : float
    tests_total         : int
    tests_passed        : int
    tests_failed        : int
    tests_errors        : int
    tests_skipped       : int
    junit_filename      : str
    environment_payload : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at          : datetime      = Field(default_factory=_utcnow, index=True)


class TestCaseResult(SQLModel, table=True):
    """One pytest/JUnit case belonging to an immutable campaign."""

    __tablename__ = "test_case_result"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    campaign_id        : int           = Field(foreign_key="test_campaign.id", index=True)
    node_id            : str
    suite_name         : str           = Field(index=True)
    name               : str
    classname          : Optional[str] = Field(default=None)
    file_path          : Optional[str] = Field(default=None)
    category           : str           = Field(index=True)
    pillar             : str           = Field(index=True)
    status             : str           = Field(index=True)
    duration_seconds   : float
    failure_message    : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    captured_output    : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    properties_payload : dict          = Field(default_factory=dict, sa_column=Column(JSON))

    __table_args__ = (
        UniqueConstraint("campaign_id", "node_id", name="uq_test_case_campaign_node"),
    )


class IngestionQuarantine(SQLModel, table=True):
    """Technical, integrity, or quality failure retained for investigation."""

    __tablename__ = "ingestion_quarantine"

    id                 : Optional[int] = Field(default=None, primary_key=True)
    processed_event_id : Optional[int] = Field(default=None, foreign_key="processed_events.id", index=True)
    device_id          : Optional[int] = Field(default=None, foreign_key="device.id", index=True)
    hive_id            : Optional[int] = Field(default=None, foreign_key="hive.id", index=True)
    stage              : str           = Field(index=True)
    reason_code        : str           = Field(index=True)
    raw_envelope       : Optional[dict] = Field(default=None, sa_column=Column(JSON, nullable=True))
    command_payload    : Optional[dict] = Field(default=None, sa_column=Column(JSON, nullable=True))
    validation_payload : Optional[dict] = Field(default=None, sa_column=Column(JSON, nullable=True))
    created_at         : datetime      = Field(default_factory=_utcnow, index=True)


class SimulationRun(SQLModel, table=True):
    """Audit of an isolated laboratory execution; never a production observation."""

    __tablename__ = "simulation_run"

    id               : Optional[int] = Field(default=None, primary_key=True)
    public_id        : str           = Field(unique=True, index=True)
    source           : str           = Field(default="SIMULATOR", index=True)
    simulation_type  : str           = Field(index=True)
    mode             : str           = Field(index=True)
    scenario_id      : Optional[str] = Field(default=None, index=True)
    hive_id          : Optional[int] = Field(default=None, foreign_key="hive.id", index=True)
    device_id        : Optional[str] = Field(default=None, index=True)
    correlation_id   : str           = Field(index=True)
    status           : str           = Field(index=True)
    input_payload    : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    decision_payload : dict          = Field(default_factory=dict, sa_column=Column(JSON))
    created_at       : datetime      = Field(default_factory=_utcnow, index=True)


class HiveTwin(SQLModel, table=True):
    """Current reliable operational projection of one physical hive."""

    __tablename__ = "hive_twin"

    id                           : Optional[int] = Field(default=None, primary_key=True)
    hive_id                      : int           = Field(foreign_key="hive.id", unique=True, index=True)
    lifecycle_status             : str           = Field(default="active", index=True)
    connectivity_status          : str           = Field(default="unknown", index=True)
    health_status                : str           = Field(default="unknown", index=True)
    reliability_status           : str           = Field(default="unknown", index=True)
    revision                     : int           = Field(default=0)
    model_version                : str           = Field(default="hive-twin-v1")
    policy_version               : str           = Field(default="twin-policy-v1")
    recency_policy_version       : str           = Field(default="twin-recency-v1")
    last_reliable_measurement_at : Optional[datetime] = Field(default=None, index=True)
    last_connectivity_check_at   : Optional[datetime] = Field(default=None, index=True)
    created_at                   : datetime      = Field(default_factory=_utcnow, index=True)
    updated_at                   : datetime      = Field(default_factory=_utcnow, index=True)


class HiveTwinMetric(SQLModel, table=True):
    """Last reliable value of one metric in a hive Twin."""

    __tablename__ = "hive_twin_metric"

    id             : Optional[int] = Field(default=None, primary_key=True)
    twin_id        : int           = Field(foreign_key="hive_twin.id", index=True)
    metric_name    : str           = Field(index=True)
    current_value  : float
    unit           : str
    observed_at    : datetime      = Field(index=True)
    measurement_id : int           = Field(foreign_key="measurement.id", index=True)
    freshness_status : str         = Field(default="fresh", index=True)
    updated_at     : datetime      = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        UniqueConstraint("twin_id", "metric_name", name="uq_hive_twin_metric_name"),
    )


class TwinEvent(SQLModel, table=True):
    """Targeted audit event emitted only when a Twin field changes."""

    __tablename__ = "twin_event"

    id                : Optional[int] = Field(default=None, primary_key=True)
    twin_id           : int           = Field(foreign_key="hive_twin.id", index=True)
    event_type        : str           = Field(index=True)
    field_name        : Optional[str] = Field(default=None, index=True)
    previous_value    : Optional[str] = Field(default=None)
    new_value         : Optional[str] = Field(default=None)
    measurement_id    : Optional[int] = Field(default=None, foreign_key="measurement.id", index=True)
    source_event_id   : Optional[str] = Field(default=None, index=True)
    policy_version    : Optional[str] = Field(default=None)
    occurred_at       : datetime      = Field(default_factory=_utcnow, index=True)


class HiveThreshold(SQLModel, table=True):
    """
    Per-hive alert thresholds set by admin or superuser.
    Falls back to global defaults when absent.
    Only one row per hive — upsert on hive_id.

    weight_drop_kg: alert when the hive loses more than this many kg
    within a rolling 24-hour window. NULL = weight alerting disabled.
    """
    __tablename__ = "hive_threshold"

    id             : Optional[int]   = Field(default=None, primary_key=True)
    hive_id        : int             = Field(foreign_key="hive.id", unique=True, index=True)
    # Temperature
    temp_attention : Optional[float] = Field(default=35.0)
    temp_urgente   : Optional[float] = Field(default=40.0)
    # Humidity
    hum_attention  : Optional[float] = Field(default=70.0)
    hum_urgente    : Optional[float] = Field(default=80.0)
    # Battery (alert when BELOW this value)
    battery_v      : Optional[float] = Field(default=3.5)
    # Sound (alert when ABOVE this value)
    sound_level    : Optional[int]   = Field(default=80)
    # Weight drop alert (alert when daily loss EXCEEDS this value in kg) (NEW)
    weight_drop_kg : Optional[float] = Field(default=None)
    # Explicit biological decision bands.  The legacy fields above remain during
    # migration so existing alert endpoints can keep their previous contract.
    temp_normal_max     : Optional[float] = Field(default=None)
    temp_warning_max    : Optional[float] = Field(default=None)
    temp_degraded_max   : Optional[float] = Field(default=None)
    hum_normal_max      : Optional[float] = Field(default=None)
    hum_warning_max     : Optional[float] = Field(default=None)
    hum_degraded_max    : Optional[float] = Field(default=None)
    battery_normal_min  : Optional[float] = Field(default=None)
    battery_warning_min : Optional[float] = Field(default=None)
    battery_degraded_min: Optional[float] = Field(default=None)
    sound_normal_max    : Optional[float] = Field(default=None)
    sound_warning_max   : Optional[float] = Field(default=None)
    sound_degraded_max  : Optional[float] = Field(default=None)
    weight_normal_max   : Optional[float] = Field(default=None)
    weight_warning_max  : Optional[float] = Field(default=None)
    weight_degraded_max : Optional[float] = Field(default=None)
    # Metadata
    updated_at: datetime = Field(
        default_factory=_utcnow,
        sa_column=Column(DateTime(timezone=True), onupdate=_utcnow),
    )
    updated_by_id  : Optional[int]   = Field(default=None, foreign_key="user.id")

    # ------ support --------

class TicketType(str, Enum):
    bug         = "bug"
    assistance  = "assistance"
    amelioration = "amelioration"
    urgence     = "urgence"


class TicketStatus(str, Enum):
    ouvert     = "ouvert"
    en_cours   = "en_cours"
    resolu     = "resolu"
    ferme      = "ferme"


class TicketPriority(str, Enum):
    basse   = "basse"
    normale = "normale"
    haute   = "haute"
    urgente = "urgente"


class SupportTicket(SQLModel, table=True):
    __tablename__ = "support_ticket"

    id             : Optional[int]      = Field(default=None, primary_key=True)
    title          : str                = Field(max_length=200)
    description    : str
    type           : TicketType         = Field(default=TicketType.assistance)
    status         : TicketStatus       = Field(default=TicketStatus.ouvert)
    priority       : TicketPriority     = Field(default=TicketPriority.normale)

    created_by_id  : Optional[int]      = Field(default=None, foreign_key="user.id")
    requester_name : Optional[str]      = Field(default=None, max_length=120)
    requester_email: Optional[str]      = Field(default=None, max_length=320, index=True)
    apiculteur_id  : Optional[int]      = Field(default=None, foreign_key="apiculteur.id", index=True)
    assigned_to_id : Optional[int]      = Field(default=None, foreign_key="user.id")

    response       : Optional[str]      = Field(default=None)
    responded_at   : Optional[datetime] = Field(default=None)

    created_at     : datetime           = Field(default_factory=_utcnow, index=True)
    updated_at: datetime = Field(
        default_factory=_utcnow,
        sa_column=Column(DateTime(timezone=True), onupdate=_utcnow),
    )
    closed_at      : Optional[datetime] = Field(default=None)


class SupportFeedback(SQLModel, table=True):
    __tablename__ = "support_feedback"

    id            : Optional[int] = Field(default=None, primary_key=True)
    user_id       : int           = Field(foreign_key="user.id", index=True)
    apiculteur_id : Optional[int] = Field(default=None, foreign_key="apiculteur.id", index=True)
    discussion_id : Optional[int] = Field(default=None, index=True)
    rating        : int           = Field(index=True)
    comment       : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    created_at    : datetime      = Field(default_factory=_utcnow, index=True)

    __table_args__ = (
        CheckConstraint("rating >= 0 AND rating <= 4", name="ck_support_feedback_rating"),
        Index("ix_support_feedback_apiculteur_created", "apiculteur_id", "created_at"),
    )


class ThresholdProfile(SQLModel, table=True):
    """
    Named reusable threshold template scoped to one apiculteur.
    Applying it to a hive upserts that hive's HiveThreshold row.
    """
    __tablename__ = "threshold_profile"

    id             : Optional[int]   = Field(default=None, primary_key=True)
    apiculteur_id  : int             = Field(foreign_key="apiculteur.id", index=True)
    name           : str
    temp_attention : Optional[float] = Field(default=None)
    temp_urgente   : Optional[float] = Field(default=None)
    hum_attention  : Optional[float] = Field(default=None)
    hum_urgente    : Optional[float] = Field(default=None)
    battery_v      : Optional[float] = Field(default=None)
    sound_level    : Optional[int]   = Field(default=None)
    weight_drop_kg : Optional[float] = Field(default=None)
    # Three consecutive boundaries make the four produced severities explicit:
    # NORMAL -> WARNING -> DEGRADED -> CRITICAL.
    temp_normal_max      : Optional[float] = Field(default=None)
    temp_warning_max     : Optional[float] = Field(default=None)
    temp_degraded_max    : Optional[float] = Field(default=None)
    hum_normal_max       : Optional[float] = Field(default=None)
    hum_warning_max      : Optional[float] = Field(default=None)
    hum_degraded_max     : Optional[float] = Field(default=None)
    battery_normal_min   : Optional[float] = Field(default=None)
    battery_warning_min  : Optional[float] = Field(default=None)
    battery_degraded_min : Optional[float] = Field(default=None)
    sound_normal_max     : Optional[float] = Field(default=None)
    sound_warning_max    : Optional[float] = Field(default=None)
    sound_degraded_max   : Optional[float] = Field(default=None)
    weight_normal_max    : Optional[float] = Field(default=None)
    weight_warning_max   : Optional[float] = Field(default=None)
    weight_degraded_max  : Optional[float] = Field(default=None)
    created_at     : datetime        = Field(default_factory=_utcnow)
    updated_at     : datetime        = Field(default_factory=_utcnow)




class ThresholdProfileGovernance(SQLModel, table=True):
    """Publication state and version metadata for a reusable threshold profile."""

    __tablename__ = "threshold_profile_governance"

    id           : Optional[int] = Field(default=None, primary_key=True)
    profile_id   : int           = Field(foreign_key="threshold_profile.id", index=True, unique=True)
    version      : str           = Field(default="1.0.0", max_length=32)
    description  : Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    is_active    : bool          = Field(default=False, index=True)
    activated_at : Optional[datetime] = Field(default=None)
    updated_at   : datetime      = Field(default_factory=_utcnow)


class Message(SQLModel, table=True):
    __tablename__ = "messages"

    id: Optional[int] = Field(default=None, primary_key=True)
    discussion_id: int = Field(index=True)
    sender_id: int = Field(foreign_key="user.id")
    sender_type: str = Field(default="user") # "user" ou "support"
    content: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    attachment_type: Optional[str] = Field(default=None) # "image", "document", "location"
    attachment_url: Optional[str] = Field(default=None, sa_column=Column(Text, nullable=True))
    latitude: Optional[float] = Field(default=None)
    longitude: Optional[float] = Field(default=None)
    created_at: datetime = Field(default_factory=datetime.utcnow)
