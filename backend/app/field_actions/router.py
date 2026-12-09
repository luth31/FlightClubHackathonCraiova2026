from typing import Literal
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session
from app.core.security import current_user
from app.database import get_db
from app.field_actions import service
from app.field_actions.schemas import ActionCommand, CreateAction

router = APIRouter(prefix='/api/field-actions', tags=['field-actions'])


@router.get('')
def list_actions(scope: Literal['mine', 'team'] = 'mine',
                 status: Literal['open', 'all', 'assigned', 'acknowledged', 'in_progress', 'blocked', 'completed', 'cancelled'] = 'open',
                 offset: int = Query(default=0, ge=0), limit: int = Query(default=50, ge=1, le=100),
                 user=Depends(current_user), db: Session = Depends(get_db)):
    return service.list_actions(db, user, scope, status, offset, limit)


@router.get('/options')
def options(user=Depends(current_user), db: Session = Depends(get_db)):
    return service.options(db, user)


@router.post('')
def create(body: CreateAction, user=Depends(current_user), db: Session = Depends(get_db)):
    return service.create(db, user, body)


@router.get('/{action_id}')
def detail(action_id: str, user=Depends(current_user), db: Session = Depends(get_db)):
    return service.serialize(db, user, service.require_action(db, user, action_id), detail=True)


@router.post('/{action_id}/commands')
def command(action_id: str, body: ActionCommand, user=Depends(current_user), db: Session = Depends(get_db)):
    return service.command(db, user, action_id, body)
