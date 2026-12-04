# Lost Item Tracker

A Flask web app that helps people get lost belongings back. Owners register an
item, print a QR code tag and stick it on the item. Whoever finds it scans the
code, says where they found it, and the owner is notified.

## Features

- **Accounts** – owners log in with an email and password (passwords are stored hashed).
- **QR tags** – view, download or print a ready-made "If found, please scan" tag.
- **Finder reports** – finders leave a location, an optional contact and a message.
- **Notifications** – new reports are highlighted in *My Items*, and owners can
  also get an email (see below).
- **Privacy** – finders only see the item and the owner's first name, never the
  owner's email. Only owners can view, edit, change or delete their own items.
- **Search and filters** on the *My Items* page.
- **Public stats page** with totals only (no personal details).
- **Security** – CSRF protection on every form, and state changes only happen
  through POST requests.

## Getting started

```bash
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Then open http://127.0.0.1:5000.

To try it with demo data, copy `sample_items.json` to `items.json` and log in as
`sam@example.com` with the password `demo123`.

To let phones on the same Wi-Fi scan the QR codes, run it with `HOST=0.0.0.0`.

## Configuration

All settings are optional environment variables.

| Variable | Purpose | Default |
| --- | --- | --- |
| `SECRET_KEY` | Signs login sessions. Set it so logins survive restarts. | random on each start |
| `DATA_FILE` | Where items are stored | `items.json` |
| `HOST` / `PORT` | Address to listen on | `127.0.0.1` / `5000` |
| `FLASK_DEBUG` | Set to `1` for debug mode | off |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` | Send email notifications. Without `SMTP_HOST`, notifications are printed to the console. | not set |

## Running the tests

```bash
pip install -r requirements-dev.txt
python -m pytest
```

## Project layout

```
app.py              Flask app (routes, storage, notifications)
templates/          HTML pages (all extend base.html)
static/style.css    Styles
tests/              Automated tests
sample_items.json   Demo data with fake people
```

## Upgrading from last year's version

Old `items.json` files still load: they are converted to the new format
automatically. Items registered before accounts existed have no password, so
the first person to register with that email creates the account and gets
access to those items.
