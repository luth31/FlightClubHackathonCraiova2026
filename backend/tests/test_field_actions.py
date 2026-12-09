from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select
from app.core.exceptions import DomainError
from app.database import SessionLocal
from app.field_actions import service
from app.field_actions.models import FieldAction, FieldActionEvent
from app.field_actions.schemas import ActionCommand
from app.people.models import User
from conftest import login


def payload(**changes):
    return {'request_id': str(uuid4()), 'title': 'Pregătește scara SP-03',
            'instructions': 'Verifică utilajul și consemnează rezultatul.',
            'assigned_to': 'technician', 'location': 'Standul 2', 'equipment_ref': 'SP-03',
            'flight_ref': 'FL101', 'due_at': (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(),
            **changes}


def create(client, **changes):
    login(client, 'technical-head')
    response = client.post('/api/field-actions', json=payload(**changes))
    assert response.status_code == 200, response.text
    return response.json()


def command(client, item, action, code=200, **extra):
    response = client.post(f'/api/field-actions/{item["id"]}/commands', json={
        'action': action, 'expected_revision': item['revision'], **extra})
    assert response.status_code == code, response.text
    return response.json()


@pytest.fixture
def relief(client, db):
    original = db.get(User, 'technician')
    person = User(id='relief-' + uuid4().hex, name='Tehnician de rezervă',
        email=f'relief-{uuid4().hex}@example.test', department=original.department, department_id=original.department_id,
        airport_id=original.airport_id, roles=['technician'], role='Tehnician', active=True,
        password_hash=original.password_hash)
    db.add(person)
    db.commit()
    return person.id


def test_employee_lifecycle_records_real_actor_and_result(client):
    item = create(client, document_id='test-tech')
    assert item['status'] == 'assigned'
    assert item['allowed_commands'] == ['reassign', 'cancel']
    login(client, 'technician')
    # Presence alone cannot acknowledge or complete work; explicit commands are required.
    command(client, item, 'complete', code=403, note='Nu am început')
    item = command(client, item, 'acknowledge')
    assert item['status'] == 'acknowledged'
    item = command(client, item, 'start')
    item = command(client, item, 'block', note='Acces temporar indisponibil')
    assert item['status'] == 'blocked'
    item = command(client, item, 'resume', note='Acces restabilit')
    command(client, item, 'complete', code=422, note='   ')
    item = command(client, item, 'complete', note='Verificare încheiată. SP-03 pregătită la stand.')
    assert item['status'] == 'completed' and not item['overdue']
    assert item['allowed_commands'] == []
    assert [event['revision'] for event in item['events']] == list(range(1, 7))
    assert [event['kind'] for event in item['events']] == ['assigned', 'acknowledge', 'start', 'block', 'resume', 'complete']
    assert item['events'][-1]['actor_id'] == 'technician'
    login(client, 'technical-head')
    fresh = client.get(f'/api/field-actions/{item["id"]}').json()
    assert fresh['events'] == item['events']
    command(client, fresh, 'reassign', code=403, note='Nu se redeschide', assigned_to='technician')
    with SessionLocal() as db:
        assert db.get(FieldAction, item['id']).status == 'completed'


def test_scope_includes_only_own_department_and_own_actions(client, relief, db):
    item = create(client, assigned_to=relief)
    login(client, 'technician')
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 404
    assert item['id'] not in {row['id'] for row in client.get('/api/field-actions?scope=team&status=all').json()['items']}
    assert client.post('/api/field-actions', json=payload()).status_code == 403
    assert client.get('/api/field-actions/options').json()['people'] == []
    login(client, 'manager')
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 404
    assert client.post('/api/field-actions', json=payload()).status_code == 403
    login(client, 'admin')
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 200
    record = db.get(FieldAction, item['id'])
    record.airport_id = 'sibiu'
    db.commit()
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 404
    assert item['id'] not in {row['id'] for row in client.get('/api/field-actions?scope=team&status=all').json()['items']}


def test_reassignment_resets_receipt_and_removes_previous_assignee_access(client, relief):
    item = create(client)
    login(client, 'technician')
    item = command(client, item, 'acknowledge')
    item = command(client, item, 'start')
    login(client, 'technical-head')
    item = command(client, item, 'reassign', assigned_to=relief, note='Înlocuire la stand')
    assert item['status'] == 'assigned'
    assert item['events'][-1]['assignee'] == 'Tehnician de rezervă'
    login(client, 'technician')
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 404
    login(client, relief)
    item = client.get(f'/api/field-actions/{item["id"]}').json()
    assert item['allowed_commands'] == ['acknowledge']
    assert item['events'][0]['assigned_to'] == 'technician'


def test_creation_retry_is_idempotent_and_conflicting_request_is_rejected(client, db):
    login(client, 'technical-head')
    body = payload()
    first = client.post('/api/field-actions', json=body).json()
    again = client.post('/api/field-actions', json=body).json()
    assert again['id'] == first['id']
    assert len(again['events']) == 1
    body['title'] = 'Altă lucrare'
    assert client.post('/api/field-actions', json=body).status_code == 409
    assert len(list(db.scalars(select(FieldActionEvent).where(FieldActionEvent.action_id == first['id'])))) == 1


def test_stale_revision_and_parallel_commands_cannot_write_two_transitions(client, db):
    item = create(client)
    login(client, 'technician')
    fresh = command(client, item, 'acknowledge')
    command(client, item, 'acknowledge', code=409)
    def start():
        with SessionLocal() as session:
            try:
                service.command(session, session.get(User, 'technician'), fresh['id'],
                    ActionCommand(action='start', expected_revision=fresh['revision']))
                return 200
            except DomainError as error:
                return error.status
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(lambda _: start(), range(2))) == [200, 409]
    events = list(db.scalars(select(FieldActionEvent).where(FieldActionEvent.action_id == item['id'])))
    assert len(events) == 3
    assert sum(event.kind == 'start' for event in events) == 1


def test_document_attachment_does_not_grant_access(client):
    login(client, 'admin')
    assert client.post('/api/field-actions', json=payload(document_id='test-contract')).status_code == 403
    assert client.post('/api/field-actions', json=payload(document_id='unknown')).status_code == 403
    assert client.post('/api/field-actions', json=payload(document_id='test-tech')).status_code == 200


def test_inactive_or_transferred_assignee_is_flagged_for_coordinator(client, relief, db):
    item = create(client, assigned_to=relief)
    person = db.get(User, relief)
    person.department = 'Conformitate'
    db.commit()
    result = client.get(f'/api/field-actions/{item["id"]}').json()
    assert result['needs_reassignment']
    assert result['allowed_commands'] == ['reassign', 'cancel']
    login(client, relief)
    assert client.get(f'/api/field-actions/{item["id"]}').status_code == 404
    person.active = False
    db.commit()
    login(client, 'technical-head')
    assert client.post('/api/field-actions', json=payload(assigned_to=relief)).status_code == 422


def test_due_time_requires_timezone_and_overdue_is_server_calculated(client, db):
    login(client, 'technical-head')
    assert client.post('/api/field-actions', json=payload(due_at='2027-01-01T10:00:00')).status_code == 422
    assert client.post('/api/field-actions', json=payload(due_at='2020-01-01T10:00:00Z')).status_code == 422
    assert client.post('/api/field-actions', json=payload(title='   ')).status_code == 422
    item = create(client)
    record = db.get(FieldAction, item['id'])
    record.due_at = '2020-01-01T10:00:00+00:00'
    db.commit()
    result = client.get(f'/api/field-actions/{item["id"]}').json()
    assert result['overdue'] and result['status'] == 'assigned'


def test_only_coordinator_can_cancel_and_only_assignee_can_execute(client):
    item = create(client)
    command(client, item, 'acknowledge', code=403)
    login(client, 'technician')
    command(client, item, 'cancel', code=403, note='Solicitare de anulare')
    login(client, 'technical-head')
    item = command(client, item, 'cancel', note='Lucrarea nu mai este necesară')
    assert item['status'] == 'cancelled' and not item['allowed_commands']


def test_unauthenticated_access_and_pagination_validation(client):
    assert client.get('/api/field-actions').status_code == 401
    login(client, 'technical-head')
    assert client.get('/api/field-actions?limit=0').status_code == 422
    assert client.get('/api/field-actions?scope=all_airports').status_code == 422
    result = client.get('/api/field-actions?scope=team&status=all&limit=1').json()
    assert len(result['items']) <= 1
    assert result['total'] >= len(result['items'])
