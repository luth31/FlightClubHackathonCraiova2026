from typing import Literal
from uuid import UUID
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class CreateAction(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    request_id: UUID
    title: str = Field(min_length=3, max_length=160)
    instructions: str = Field(min_length=3, max_length=3000)
    assigned_to: str = Field(min_length=1, max_length=100)
    location: str = Field(min_length=2, max_length=160)
    equipment_ref: str = Field(default='', max_length=80)
    flight_ref: str = Field(default='', max_length=80)
    document_id: str | None = Field(default=None, min_length=1, max_length=100)
    priority: Literal['normal', 'urgent'] = 'normal'
    due_at: AwareDatetime


class ActionCommand(BaseModel):
    model_config = ConfigDict(extra='forbid', str_strip_whitespace=True)
    action: Literal['acknowledge', 'start', 'block', 'resume', 'complete', 'reassign', 'cancel']
    expected_revision: int = Field(ge=1)
    note: str = Field(default='', max_length=3000)
    assigned_to: str | None = Field(default=None, min_length=1, max_length=100)
