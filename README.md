# QuickSlot

QuickSlot shares appointment availability across browsers through a Flask API and SQLite. Each specialist can have one booking per date and half-hour slot (India Standard Time). A browser cookie identifies the bookings that browser can view or cancel. Previous device-only bookings are displayed separately as historical records.

## Run

Use Python 3.10 or later. From this directory:

    python -m venv .venv
    source .venv/bin/activate
    pip install -r requirements.txt
    flask --app server run --host=0.0.0.0

Open port 5000 on the server. To try two phones on the same Wi-Fi, open the same server LAN address on both. Select the same specialist, future date and time before confirming on either phone. Only the first reservation succeeds. Cancel it to reopen the slot.

For hosting, run gunicorn server:app with HTTPS, set COOKIE_SECURE=1, and point BOOKINGS_DB to a database file on a persistent local volume shared by the service workers. The database file must survive restarts and redeployments.
