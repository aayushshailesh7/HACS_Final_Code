# Tagback

*Formerly the Lost Item Tracker.*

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
- **Interactive home page** – liquid cursor reveal, a 3D flythrough, throwable
  objects, particle effects, a scroll-driven 3D tag and more, all hand-written
  with no libraries. Motion is skipped for people who turn on "reduce motion".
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

## Hosting it online

The app stores items in a JSON file, so pick a host with **permanent storage**
and run **one** worker process.

### PythonAnywhere (free)

1. Sign up at pythonanywhere.com and open a **Bash console**.
2. `git clone` this repository, then `pip install --user -r HACS_Final_Code/requirements.txt`.
3. On the **Web** tab, add a new web app with *Manual configuration* (Python 3.10+).
4. Open the WSGI configuration file it links to, replace its contents with
   `pythonanywhere_wsgi.py`, and set your username and a long random `SECRET_KEY`.
5. Click **Reload**. Your site is at `https://<username>.pythonanywhere.com`.

### Render

`render.yaml` is a ready-made blueprint: in Render choose **New > Blueprint**
and select this repository. It uses the Starter plan because free instances
lose their files when they restart.

### Anywhere else

`Procfile` works on hosts that read one (Railway, Heroku and others). Set
`SECRET_KEY`, `TRUST_PROXY=1`, `HTTPS=1` and point `DATA_FILE` at a folder that
survives restarts.

## Configuration

All settings are optional environment variables.

| Variable | Purpose | Default |
| --- | --- | --- |
| `SECRET_KEY` | Signs login sessions. Set it so logins survive restarts. | random on each start |
| `DATA_FILE` | Where items are stored | `items.json` |
| `HOST` / `PORT` | Address to listen on | `127.0.0.1` / `5000` |
| `FLASK_DEBUG` | Set to `1` for debug mode | off |
| `TRUST_PROXY` | Set to `1` behind a hosting proxy so QR codes use the public address | off |
| `HTTPS` | Set to `1` when served over https (secure login cookies) | off |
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
static/style.css    Styles for the app pages
static/fx.css       Styles for the home page and effects
static/js/fx/       One small JavaScript module per effect
tests/              Automated tests
sample_items.json   Demo data with fake people
```

## Upgrading from last year's version

Old `items.json` files still load: they are converted to the new format
automatically. Items registered before accounts existed have no password, so
the first person to register with that email creates the account and gets
access to those items.

## Demo data

The live site's Stats page includes a few thousand generated demo items so it
looks lived in, and the page says so. To do the same:

```bash
python scripts/seed_demo.py items.json items-with-demo.json
```

Demo items are flagged `"demo": true` and use owners on the reserved
`.invalid` domain, so no email is ever sent to them and nobody can log in as
them. Rerunning replaces the earlier demo data and keeps real items.
