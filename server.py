import os
import re
import secrets
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

from flask import Flask, abort, jsonify, request, send_from_directory

app = Flask(__name__, static_folder=None)
app.config['MAX_CONTENT_LENGTH'] = 8192
ROOT = Path(__file__).resolve().parent
DB = os.environ.get('BOOKINGS_DB', str(ROOT / 'bookings.sqlite3'))
IST = timezone(timedelta(hours=5, minutes=30))
with closing(sqlite3.connect(DB)) as db:
    db.execute('''CREATE TABLE IF NOT EXISTS bookings (
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, providerId INTEGER NOT NULL,
        date TEXT NOT NULL, slot TEXT NOT NULL, notes TEXT NOT NULL,
        UNIQUE(providerId,date,slot))''')


@app.get('/')
@app.get('/<filename>')
def assets(filename='index.html'):
    if filename not in ('index.html', 'app.js', 'style.css'):
        abort(404)
    return send_from_directory(ROOT, filename)


@app.after_request
def private(response):
    if request.path.startswith('/api/'):
        response.headers['Cache-Control'] = 'no-store'
    return response


@app.get('/api/slots')
def occupied():
    with closing(sqlite3.connect(DB)) as db:
        rows = db.execute('SELECT slot FROM bookings WHERE providerId=? AND date=?',
                          (request.args.get('providerId'), request.args.get('date')))
        return jsonify([row[0] for row in rows])


@app.route('/api/bookings', methods=['GET', 'POST', 'DELETE'])
@app.delete('/api/bookings/<booking_id>')
def bookings(booking_id=None):
    owner = request.cookies.get('quickslot_owner', '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{43}', owner):
        if request.method != 'GET':
            abort(403)
        owner = secrets.token_urlsafe(32)
    with closing(sqlite3.connect(DB, timeout=10)) as db, db:
        db.row_factory = sqlite3.Row
        if request.method == 'GET':
            rows = db.execute('SELECT id,providerId,date,slot,notes FROM bookings WHERE owner=?', (owner,))
            response = jsonify([dict(row) for row in rows])
            response.set_cookie('quickslot_owner', owner, httponly=True, samesite='Strict',
                                secure=request.is_secure or os.getenv('COOKIE_SECURE') == '1', max_age=31536000)
            return response
        if not request.is_json:
            abort(415)
        if request.method == 'DELETE':
            if booking_id:
                db.execute('DELETE FROM bookings WHERE owner=? AND id=?', (owner, booking_id))
            else:
                db.execute('DELETE FROM bookings WHERE owner=?', (owner,))
            return '', 204
        data = request.get_json()
        if not isinstance(data, dict):
            abort(400)
        provider, date, slot, notes = (data.get(k) for k in ('providerId', 'date', 'slot', 'notes'))
        if type(provider) != int or not 1 <= provider <= 5 or not isinstance(notes, str) or len(notes)>2000:
            abort(400)
        if not isinstance(date, str) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', date):
            abort(400)
        if not isinstance(slot, str) or not re.fullmatch(r'(09|1[0-7]):(00|30)', slot):
            abort(400)
        try:
            start = datetime.fromisoformat(f'{date}T{slot}:00').replace(tzinfo=IST)
        except ValueError:
            abort(400)
        if start <= datetime.now(IST):
            return jsonify(error='This time has passed.'), 400
        try:
            db.execute('INSERT INTO bookings VALUES (?,?,?,?,?,?)',
                       (secrets.token_hex(16), owner, provider, date, slot, notes))
        except sqlite3.IntegrityError:
            return jsonify(error='Slot already booked. Choose another time.'), 409
        return jsonify(confirmed=True), 201
