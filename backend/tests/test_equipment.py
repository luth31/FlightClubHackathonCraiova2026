from uuid import uuid4
from datetime import timedelta
from conftest import login
from app.config import settings
from app.equipment.models import Equipment
from app.people.models import User


def create(client, **fields):
    login(client)
    response = client.post('/api/equipment', json={'code': 'QA-' + uuid4().hex[:8], 'name': 'Bandă bagaje test',
        'category': 'Bandă bagaje', 'location': 'Terminal', **fields})
    assert response.status_code == 201, response.text
    return response.json()


def work(client, asset, incident_id=None):
    response = client.post(f'/api/equipment/{asset["id"]}/jobs', json={'title': 'Verifică și repară banda',
        'assigned_to': 'technician', 'due_date': str(settings.reference_date - timedelta(days=1)), 'incident_id': incident_id})
    assert response.status_code == 201, response.text
    return response.json()['jobs'][0]


def act(client, asset, job, action, expected=200, **extra):
    response = client.post(f'/api/equipment/{asset["id"]}/jobs/{job["id"]}/actions',
        json={'action': action, 'revision': job['revision'], **extra})
    assert response.status_code == expected, response.text
    return next((j for j in response.json().get('jobs', []) if j['id'] == job['id']), None)


def test_fault_to_verified_repair_keeps_availability_separate(client):
    asset = create(client)
    endpoint = '/api/equipment/' + asset['id']
    incident = client.post(endpoint + '/incidents', json={'title': 'Banda este oprită', 'description': 'Motorul nu pornește.', 'severity': 'high'}).json()['incidents'][0]
    job = work(client, asset, incident['id'])
    act(client, asset, job, 'acknowledge', 403)
    login(client, 'technician')
    assert any(a['id'] == job['id'] for a in client.get('/api/workspace/home').json()['actions'])
    act(client, asset, job, 'submit', 409, comment='Lucrare efectuată')
    first = job
    job = act(client, asset, job, 'acknowledge')
    act(client, asset, first, 'start', 409)
    job = act(client, asset, job, 'start')
    act(client, asset, job, 'submit', 422)
    job = act(client, asset, job, 'block', comment='Piesă lipsă. Următoarea actualizare mâine.')
    job = act(client, asset, job, 'start')
    job = act(client, asset, job, 'submit', comment='Motor reparat. Proba de funcționare înregistrată.')
    act(client, asset, job, 'verify', 403, comment='Verificarea mea')
    login(client)
    current = client.get(endpoint).json()
    assert client.post(endpoint + '/availability', json={'status': 'available', 'revision': current['revision'], 'comment': 'Verificare tehnică'}).status_code == 409
    job = act(client, asset, job, 'reject', comment='Repetă testul sub sarcină.')
    login(client, 'technician')
    job = act(client, asset, job, 'submit', comment='Testul sub sarcină a fost repetat și documentat.')
    login(client)
    job = act(client, asset, job, 'verify', comment='Verificare independentă efectuată.')
    current = client.get(endpoint).json()
    assert job['status'] == 'closed'
    assert current['status'] == 'unknown'
    assert current['incidents'][0]['status'] == 'resolved'
    assert len(current['history']) >= 9
    available = client.post(endpoint + '/availability', json={'status': 'available', 'revision': current['revision'], 'comment': 'Disponibilitate verificată după proba finală.'})
    assert available.status_code == 200, available.text
    assert available.json()['status'] == 'available'
    login(client, 'technician')
    assert any(e.get('equipment_id') == asset['id'] for e in client.get('/api/workspace/home').json()['activity'])
    login(client)
    # A subsequent report invalidates the previous confirmation without pretending to diagnose it.
    report = client.post(endpoint + '/incidents', json={'title': 'Zgomot nou', 'description': 'Zgomot observat la pornire.'})
    assert report.json()['status'] == 'unknown'


def test_equipment_access_assignment_and_linked_document_boundaries(client, db):
    asset = create(client, document_id='test-contract')
    login(client, 'technician')
    assert client.get('/api/equipment/' + asset['id']).json()['document_id'] is None
    assert client.post('/api/equipment', json={'code': 'DENIED', 'name': 'Alt echipament', 'category': 'Bandă', 'location': 'Terminal'}).status_code == 403
    assert client.post('/api/equipment/' + asset['id'] + '/availability', json={'revision': asset['revision'], 'status': 'available', 'comment': 'Fără autoritate'}).status_code == 403
    login(client)
    bad = client.post('/api/equipment/' + asset['id'] + '/jobs', json={'title': 'Lucrare nepotrivită', 'assigned_to': 'finance', 'due_date': str(settings.reference_date)})
    assert bad.status_code == 422
    other = Equipment(id='other-' + uuid4().hex, airport_id='carpati', code='PRIVATE', name='Alt aeroport', category='Bandă', location='Terminal', department='Tehnic', status='unknown', supplier='', revision=1, created_at='2026-01-01', updated_at='2026-01-01')
    db.add(other); db.commit()
    assert other.id not in [a['id'] for a in client.get('/api/equipment').json()['items']]
    assert client.get('/api/equipment/' + other.id).status_code == 404
    assert client.post('/api/equipment/' + other.id + '/incidents', json={'title': 'Acces interzis', 'description': 'Incident în alt aeroport'}).status_code == 404


def test_incident_requires_all_jobs_verified_and_reassignment_is_audited(client):
    asset = create(client)
    endpoint = '/api/equipment/' + asset['id']
    incident = client.post(endpoint + '/incidents', json={'title': 'Două reparații', 'description': 'Sunt necesare două intervenții.'}).json()['incidents'][0]
    first = work(client, asset, incident['id'])
    response = client.post(endpoint + '/jobs', json={'title': 'A doua verificare', 'incident_id': incident['id'], 'assigned_to': 'technician', 'due_date': str(settings.reference_date)})
    second = next(j for j in response.json()['jobs'] if j['id'] != first['id'])
    first = act(client, asset, first, 'assign', assigned_to='technician', comment='Responsabil confirmat.')
    login(client, 'technician')
    first = act(client, asset, first, 'acknowledge')
    first = act(client, asset, first, 'start')
    first = act(client, asset, first, 'submit', comment='Prima intervenție încheiată.')
    login(client)
    act(client, asset, first, 'verify', comment='Prima verificare efectuată.')
    current = client.get(endpoint).json()
    assert current['incidents'][0]['status'] == 'open'
    assert any(j['id'] == second['id'] and j['status'] == 'assigned' for j in current['jobs'])


def test_independent_verifier_required_even_with_combined_roles(client, db):
    asset = create(client)
    job = work(client, asset)
    person = db.get(User, 'technician')
    roles = list(person.roles)
    person.roles = roles + ['director']; db.commit()
    try:
        login(client, 'technician')
        job = act(client, asset, job, 'acknowledge')
        job = act(client, asset, job, 'start')
        job = act(client, asset, job, 'submit', comment='Lucrare efectuată de tehnician.')
        act(client, asset, job, 'verify', 403, comment='Nu poate verifica propria lucrare.')
    finally:
        person.roles = roles; db.commit()


def test_transferred_technician_cannot_continue_old_work(client, db):
    asset = create(client)
    job = work(client, asset)
    person = db.get(User, 'technician')
    old_department = person.department
    person.department = 'Financiar'; db.commit()
    try:
        login(client, 'technician')
        detail = client.get('/api/equipment/' + asset['id']).json()['jobs'][0]
        assert detail['needs_reassignment'] and not detail['can_work']
        act(client, asset, job, 'acknowledge', 403)
    finally:
        person.department = old_department; db.commit()
