from sqlalchemy import ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base


class FieldAction(Base):
    __tablename__ = 'field_actions'
    __table_args__ = (UniqueConstraint('airport_id', 'request_id'),)
    id: Mapped[str] = mapped_column(String, primary_key=True)
    airport_id: Mapped[str] = mapped_column(String, index=True)
    request_id: Mapped[str] = mapped_column(String)
    request_fingerprint: Mapped[str] = mapped_column(String)
    title: Mapped[str] = mapped_column(String)
    instructions: Mapped[str] = mapped_column(Text)
    department: Mapped[str] = mapped_column(String)
    assigned_to: Mapped[str] = mapped_column(ForeignKey('users.id'))
    created_by: Mapped[str] = mapped_column(ForeignKey('users.id'))
    location: Mapped[str] = mapped_column(String)
    equipment_ref: Mapped[str] = mapped_column(String, default='')
    flight_ref: Mapped[str] = mapped_column(String, default='')
    document_id: Mapped[str | None] = mapped_column(ForeignKey('documents.id'), nullable=True)
    priority: Mapped[str] = mapped_column(String, default='normal')
    status: Mapped[str] = mapped_column(String, default='assigned')
    due_at: Mapped[str] = mapped_column(String)
    created_at: Mapped[str] = mapped_column(String)
    updated_at: Mapped[str] = mapped_column(String)
    revision: Mapped[int] = mapped_column(Integer, default=1)
    __mapper_args__ = {'version_id_col': revision}


class FieldActionEvent(Base):
    __tablename__ = 'field_action_events'
    __table_args__ = (UniqueConstraint('action_id', 'revision'),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    action_id: Mapped[str] = mapped_column(ForeignKey('field_actions.id'), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    kind: Mapped[str] = mapped_column(String)
    actor_id: Mapped[str] = mapped_column(String)
    actor: Mapped[str] = mapped_column(String)
    assigned_to: Mapped[str] = mapped_column(String)
    assignee: Mapped[str] = mapped_column(String)
    status: Mapped[str] = mapped_column(String)
    note: Mapped[str] = mapped_column(Text, default='')
    created_at: Mapped[str] = mapped_column(String)
