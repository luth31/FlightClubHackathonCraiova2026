"""Assigned field work. Presence and simulation events never complete an action."""
import hashlib
from datetime import datetime, timezone
from uuid import uuid4
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm.exc import StaleDataError
from app.config import settings
from app.core.audit import now, record
from app.core.exceptions import DomainError
from app.core.security import can_read, has_role
from app.documents.models import Document
from app.people.management import is_head
from app.people.models import User
from app.people.organization import canonical_department
from app.field_actions.models import FieldAction, FieldActionEvent

TERMINAL = {'completed', 'cancelled'}
TRANSITIONS = {
    'acknowledge': ({'assigned'}, 'acknowledged'),
    'start': ({'acknowledged'}, 'in_progress'),
    'block': ({'acknowledged', 'in_progress'}, 'blocked'),
    'resume': ({'blocked'}, 'in_progress'),
    'complete': ({'in_progress'}, 'completed'),
}


def can_manage(db, user, department=None):
    return user.active and user.airport_id == settings.airport_id and (
        has_role(user, 'director') or is_head(db, user, department))


def assignment_valid(db, item):
    person = db.get(User, item.assigned_to)
    return bool(person and person.active and person.airport_id == item.airport_id
                and canonical_department(person.department) == item.department)


def visible(db, user, item):
    return item.airport_id == user.airport_id == settings.airport_id and (
        can_manage(db, user, item.department) or
        (item.assigned_to == user.id and assignment_valid(db, item)))


def require_action(db, user, action_id):
    item = db.get(FieldAction, action_id)
    if not item or not visible(db, user, item):
        raise DomainError('Acțiunea nu a fost găsită.', 404)
    return item


def assignee(db, user, user_id, department=None):
    person = db.get(User, user_id)
    if not person or not person.active or person.airport_id != user.airport_id:
        raise DomainError('Alege o persoană activă din acest aeroport.', 422)
    target_department = canonical_department(person.department)
    if department and target_department != department:
        raise DomainError('Reatribuirea se face în același departament.', 422)
    if not can_manage(db, user, target_department):
        raise DomainError('Nu poți atribui acțiuni acestui departament.', 403)
    return person


def check_document(db, user, person, document_id):
    if not document_id:
        return
    document = db.get(Document, document_id)
    if not document or not can_read(user, document) or not can_read(person, document):
        raise DomainError('Documentul trebuie să fie accesibil atât coordonatorului, cât și responsabilului.', 403)


def permissions(db, user, item):
    manage = can_manage(db, user, item.department) and item.status not in TERMINAL
    own = item.assigned_to == user.id and assignment_valid(db, item)
    commands = [key for key, (sources, _) in TRANSITIONS.items() if own and item.status in sources]
    if manage:
        commands += ['reassign', 'cancel']
    return commands


def serialize(db, user, item, detail=False):
    result = {key: getattr(item, key) for key in (
        'id', 'title', 'instructions', 'department', 'assigned_to', 'created_by',
        'location', 'equipment_ref', 'flight_ref', 'priority', 'status', 'due_at',
        'created_at', 'updated_at', 'revision')}
    person = db.get(User, item.assigned_to)
    result['assignee'] = person.name if person else 'Persoană indisponibilă'
    result['needs_reassignment'] = item.status not in TERMINAL and not assignment_valid(db, item)
    result['overdue'] = item.status not in TERMINAL and item.due_at < now()
    result['allowed_commands'] = permissions(db, user, item)
    document = db.get(Document, item.document_id) if item.document_id else None
    result['document'] = {'id': document.id, 'title': document.title} if document and can_read(user, document) else None
    if detail:
        result['events'] = [{key: getattr(event, key) for key in (
            'id', 'revision', 'kind', 'actor_id', 'actor', 'assigned_to', 'assignee', 'status', 'note', 'created_at')}
            for event in db.scalars(select(FieldActionEvent).where(FieldActionEvent.action_id == item.id)
                                   .order_by(FieldActionEvent.revision))]
    return result


def options(db, user):
    people = [person for person in db.scalars(select(User).where(
        User.airport_id == user.airport_id, User.active == True).order_by(User.name))
        if can_manage(db, user, canonical_department(person.department))]
    return {'can_create': can_manage(db, user), 'people': [
        {'id': person.id, 'name': person.name, 'department': canonical_department(person.department)} for person in people]}


def list_actions(db, user, scope, status, offset, limit):
    # Authorization is applied before filtering and pagination, including counts.
    items = [item for item in db.scalars(select(FieldAction).where(
        FieldAction.airport_id == user.airport_id).order_by(FieldAction.due_at, FieldAction.id))
        if visible(db, user, item) and (scope != 'mine' or item.assigned_to == user.id)]
    counts = {'open': sum(item.status not in TERMINAL for item in items),
              'blocked': sum(item.status == 'blocked' for item in items),
              'overdue': sum(item.status not in TERMINAL and item.due_at < now() for item in items)}
    filtered = [item for item in items if status == 'all' or
                (status == 'open' and item.status not in TERMINAL) or item.status == status]
    return {'items': [serialize(db, user, item) for item in filtered[offset:offset + limit]],
            'total': len(filtered), 'counts': counts, 'can_create': can_manage(db, user)}


def event(db, user, item, kind, note):
    person = db.get(User, item.assigned_to)
    db.add(FieldActionEvent(action_id=item.id, revision=item.revision, kind=kind,
        actor_id=user.id, actor=user.name, assigned_to=item.assigned_to, assignee=person.name,
        status=item.status, note=note, created_at=item.updated_at))
    # Detailed instructions and evidence remain in the action's scoped history.
    record(db, user, 'field_action_' + kind, detail=f'{item.id}; rev {item.revision}')


def create(db, user, body):
    if not can_manage(db, user):
        raise DomainError('Numai coordonatorul departamentului sau directorul poate atribui acțiuni.', 403)
    fingerprint = hashlib.sha256((user.id + body.model_dump_json()).encode()).hexdigest()

    def existing():
        item = db.scalar(select(FieldAction).where(FieldAction.airport_id == user.airport_id,
                                                   FieldAction.request_id == str(body.request_id)))
        if item:
            if item.request_fingerprint != fingerprint:
                raise DomainError('Identificatorul cererii a fost deja folosit pentru altă acțiune.', 409)
            return serialize(db, user, require_action(db, user, item.id), detail=True)

    previous = existing()
    if previous:
        return previous
    person = assignee(db, user, body.assigned_to)
    check_document(db, user, person, body.document_id)
    if body.due_at <= datetime.now(timezone.utc):
        raise DomainError('Alege un termen viitor pentru această acțiune.', 422)
    timestamp = now()
    item = FieldAction(id='action-' + uuid4().hex, airport_id=user.airport_id,
        request_id=str(body.request_id), request_fingerprint=fingerprint,
        **body.model_dump(exclude={'request_id', 'due_at'}), department=canonical_department(person.department),
        created_by=user.id, status='assigned', due_at=body.due_at.astimezone(timezone.utc).isoformat(),
        created_at=timestamp, updated_at=timestamp)
    try:
        db.add(item)
        db.flush()
        event(db, user, item, 'assigned', '')
        db.commit()
    except IntegrityError:
        db.rollback()
        previous = existing()
        if previous:
            return previous
        raise
    return serialize(db, user, item, detail=True)


def command(db, user, action_id, body):
    item = require_action(db, user, action_id)
    if item.revision != body.expected_revision:
        raise DomainError('Acțiunea s-a schimbat. Reîncarcă înainte de a continua.', 409)
    if body.action not in permissions(db, user, item):
        raise DomainError('Acțiunea nu este permisă pentru acest responsabil sau această stare.', 403)
    if body.action in {'block', 'resume', 'complete', 'reassign', 'cancel'} and len(body.note) < 3:
        raise DomainError('Adaugă o explicație sau rezultatul lucrării (minimum 3 caractere).', 422)
    if body.action != 'reassign' and body.assigned_to is not None:
        raise DomainError('Responsabilul poate fi schimbat numai prin reatribuire.', 422)
    if body.action == 'reassign':
        person = assignee(db, user, body.assigned_to, item.department)
        if person.id == item.assigned_to:
            raise DomainError('Alege un alt responsabil.', 422)
        check_document(db, user, person, item.document_id)
        item.assigned_to = person.id
        item.status = 'assigned'
    elif body.action == 'cancel':
        item.status = 'cancelled'
    else:
        item.status = TRANSITIONS[body.action][1]
    item.updated_at = now()
    try:
        db.flush()  # Optimistic version check precedes history and audit insertion.
        event(db, user, item, body.action, body.note)
        db.commit()
    except StaleDataError:
        db.rollback()
        raise DomainError('Acțiunea s-a schimbat. Reîncarcă înainte de a continua.', 409)
    return serialize(db, user, item, detail=True)
