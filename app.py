"""Tagback (formerly Lost Item Tracker) - a Flask app that helps return lost belongings using QR codes."""

import json
import os
import secrets
import smtplib
import tempfile
import threading
import uuid
from datetime import datetime
from email.message import EmailMessage
from functools import wraps
from io import BytesIO

import qrcode
from flask import (
    Flask,
    abort,
    flash,
    jsonify,
    redirect,
    render_template,
    request,
    send_file,
    session,
    url_for,
)
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import check_password_hash, generate_password_hash

STATUSES = ("safe", "lost", "found")
TIME_FORMAT = "%Y-%m-%d %H:%M"
MIN_PASSWORD_LENGTH = 6

# Maximum lengths for text fields, so one form can't fill up the data file.
LIMITS = {
    "item_name": 80,
    "description": 500,
    "owner_name": 80,
    "email": 120,
    "finder_name": 80,
    "finder_contact": 120,
    "location": 200,
    "message": 1000,
}

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
    DATA_FILE=os.environ.get("DATA_FILE", "items.json"),
    MAX_CONTENT_LENGTH=64 * 1024,
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.environ.get("HTTPS") == "1",
)

# Hosting services put the app behind a proxy. Trusting its headers makes
# QR codes and links use the public https:// address instead of an internal one.
if os.environ.get("TRUST_PROXY") == "1":
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)

_data_lock = threading.Lock()


# ---------------------------------------------------------------------------
# Data storage
# ---------------------------------------------------------------------------

def _empty_data():
    return {"items": {}, "owners": {}}


def load_data():
    """Load everything from the JSON file.

    Older versions of the app stored a flat {item_id: item} dictionary, so
    that format is upgraded automatically.
    """
    path = app.config["DATA_FILE"]
    if not os.path.exists(path):
        return _empty_data()
    with open(path, "r", encoding="utf-8") as f:
        try:
            data = json.load(f)
        except json.JSONDecodeError:
            return _empty_data()

    if "items" not in data:  # legacy format
        data = {"items": data, "owners": {}}
    data.setdefault("owners", {})

    for item in data["items"].values():
        item.setdefault("status", "safe")
        item.setdefault("description", "")
        item.setdefault("scan_history", [])
        item["owner_email"] = item.get("owner_email", "").lower().strip()
    return data


def save_data(data):
    """Write the data file atomically so a crash can't leave it half-written."""
    path = app.config["DATA_FILE"]
    folder = os.path.dirname(os.path.abspath(path))
    fd, tmp_path = tempfile.mkstemp(dir=folder, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)
        os.replace(tmp_path, path)
    except BaseException:
        if os.path.exists(tmp_path):
            os.remove(tmp_path)
        raise


def now():
    return datetime.now().strftime(TIME_FORMAT)


def clean(value, field):
    """Strip whitespace and cut text to the field's maximum length."""
    return (value or "").strip()[: LIMITS[field]]


def new_item_id(items):
    while True:
        item_id = uuid.uuid4().hex[:8]
        if item_id not in items:
            return item_id


def unread_count(item):
    return sum(1 for scan in item.get("scan_history", []) if not scan.get("seen", True))


# ---------------------------------------------------------------------------
# Accounts, sessions and CSRF protection
# ---------------------------------------------------------------------------

def current_email():
    return session.get("email")


def login_required(view):
    @wraps(view)
    def wrapper(*args, **kwargs):
        if not current_email():
            flash("Please log in to continue.", "warning")
            return redirect(url_for("login", next=request.path))
        return view(*args, **kwargs)

    return wrapper


def get_owned_item(data, item_id):
    """Return the item if the logged-in user owns it, otherwise stop with 404.

    A 404 (not 403) is used so strangers can't tell which item IDs exist.
    """
    item = data["items"].get(item_id)
    if item is None or item["owner_email"] != current_email():
        abort(404)
    return item


def csrf_token():
    if "csrf_token" not in session:
        session["csrf_token"] = secrets.token_hex(16)
    return session["csrf_token"]


@app.before_request
def check_csrf():
    if request.method == "POST" and not request.path.startswith("/api/"):
        sent = request.form.get("csrf_token", "")
        if not sent or not secrets.compare_digest(sent, session.get("csrf_token", "")):
            abort(400, "The form expired. Please go back, refresh the page and try again.")


@app.context_processor
def inject_globals():
    return {"csrf_token": csrf_token, "logged_in_email": current_email()}


def safe_next_url(target):
    """Only allow redirects to pages on this site."""
    if target and target.startswith("/") and not target.startswith("//"):
        return target
    return url_for("my_items")


# ---------------------------------------------------------------------------
# Notifications
# ---------------------------------------------------------------------------

def notify_owner(item, scan):
    """Email the owner when their item is found.

    Email is sent only when SMTP_HOST is set. The notice is always printed to
    the console as well, so the app still works without an email server.
    """
    lines = [
        f"Good news! Someone found your {item['item_name']}.",
        "",
        f"Found by: {scan['finder_name']}",
        f"Location: {scan['location']}",
        f"Time: {scan['time']}",
    ]
    if scan.get("finder_contact"):
        lines.append(f"Contact: {scan['finder_contact']}")
    if scan.get("message"):
        lines += ["", f"Message: {scan['message']}"]
    body = "\n".join(lines)

    print(f"\n{'=' * 40}\n  ITEM FOUND NOTIFICATION -> {item['owner_email']}\n{'=' * 40}")
    print(body)
    print(f"{'=' * 40}\n")

    host = os.environ.get("SMTP_HOST")
    if not host:
        return False

    msg = EmailMessage()
    msg["Subject"] = f"Tagback: your {item['item_name']} was found!"
    msg["From"] = os.environ.get("MAIL_FROM", os.environ.get("SMTP_USER", "no-reply@localhost"))
    msg["To"] = item["owner_email"]
    msg.set_content(body)
    try:
        with smtplib.SMTP(host, int(os.environ.get("SMTP_PORT", 587)), timeout=10) as smtp:
            smtp.starttls()
            if os.environ.get("SMTP_USER"):
                smtp.login(os.environ["SMTP_USER"], os.environ.get("SMTP_PASSWORD", ""))
            smtp.send_message(msg)
        return True
    except (OSError, smtplib.SMTPException) as exc:
        app.logger.warning("Could not send email notification: %s", exc)
        return False


def record_scan(data, item_id, location, finder_name="Anonymous", finder_contact="", message=""):
    item = data["items"][item_id]
    scan = {
        "time": now(),
        "location": location or "Not provided",
        "finder_name": finder_name or "Anonymous",
        "finder_contact": finder_contact,
        "message": message,
        "seen": False,
    }
    item["scan_history"].append(scan)
    item["status"] = "found"
    return item, scan


# ---------------------------------------------------------------------------
# Pages
# ---------------------------------------------------------------------------

@app.route("/")
def home():
    return render_template("index.html")


@app.route("/register", methods=["GET", "POST"])
def register():
    """Register a new item (and create an account the first time)."""
    if request.method == "GET":
        return render_template("register.html", form={})

    form = {
        "item_name": clean(request.form.get("item_name"), "item_name"),
        "description": clean(request.form.get("description"), "description"),
        "owner_name": clean(request.form.get("owner_name"), "owner_name"),
        "owner_email": clean(request.form.get("owner_email"), "email").lower(),
    }
    password = request.form.get("password", "")

    with _data_lock:
        data = load_data()
        logged_in = current_email()
        if logged_in:
            form["owner_email"] = logged_in
            owner = data["owners"].get(logged_in, {})
            form["owner_name"] = form["owner_name"] or owner.get("name", "")

        errors = []
        if not form["item_name"]:
            errors.append("Please enter an item name.")
        if not form["owner_name"]:
            errors.append("Please enter your name.")
        if "@" not in form["owner_email"]:
            errors.append("Please enter a valid email address.")

        if not logged_in and not errors:
            owner = data["owners"].get(form["owner_email"])
            if owner:
                if not check_password_hash(owner["password_hash"], password):
                    errors.append(
                        "That email already has an account. Enter its password, or log in first."
                    )
            elif len(password) < MIN_PASSWORD_LENGTH:
                errors.append(f"Please choose a password of at least {MIN_PASSWORD_LENGTH} characters.")
            else:
                data["owners"][form["owner_email"]] = {
                    "name": form["owner_name"],
                    "password_hash": generate_password_hash(password),
                    "created": now(),
                }

        if errors:
            for error in errors:
                flash(error, "error")
            return render_template("register.html", form=form), 400

        item_id = new_item_id(data["items"])
        data["items"][item_id] = {
            "item_name": form["item_name"],
            "owner_name": form["owner_name"],
            "owner_email": form["owner_email"],
            "description": form["description"],
            "status": "safe",
            "registered": now(),
            "scan_history": [],
        }
        save_data(data)

    session["email"] = form["owner_email"]
    return render_template("success.html", item_id=item_id, item_name=form["item_name"])


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = clean(request.form.get("email"), "email").lower()
        password = request.form.get("password", "")
        owner = load_data()["owners"].get(email)
        if owner and check_password_hash(owner["password_hash"], password):
            session.clear()
            session["email"] = email
            flash(f"Welcome back, {owner['name']}!", "success")
            return redirect(safe_next_url(request.form.get("next")))
        flash("Incorrect email or password.", "error")
        return render_template("login.html", email=email, next=request.form.get("next", "")), 401
    return render_template("login.html", email="", next=request.args.get("next", ""))


@app.route("/logout", methods=["POST"])
def logout():
    session.clear()
    flash("You have been logged out.", "success")
    return redirect(url_for("home"))


@app.route("/my-items")
@login_required
def my_items():
    data = load_data()
    email = current_email()
    query = request.args.get("q", "").strip().lower()
    status_filter = request.args.get("status", "")

    all_items = [
        {"id": item_id, "unread": unread_count(item), **item}
        for item_id, item in data["items"].items()
        if item["owner_email"] == email
    ]
    stats = {"total": len(all_items)}
    for status in STATUSES:
        stats[status] = sum(1 for i in all_items if i["status"] == status)

    items = all_items
    if query:
        items = [
            i for i in items
            if query in i["item_name"].lower() or query in i["description"].lower()
        ]
    if status_filter in STATUSES:
        items = [i for i in items if i["status"] == status_filter]
    # Items with new reports first, then lost items, then newest registrations.
    items.sort(key=lambda i: i["registered"], reverse=True)
    items.sort(key=lambda i: (i["unread"] == 0, i["status"] != "lost"))

    return render_template(
        "my_items.html",
        items=items,
        email=email,
        stats=stats,
        query=query,
        status_filter=status_filter,
    )


@app.route("/view/<item_id>")
@login_required
def view_item(item_id):
    with _data_lock:
        data = load_data()
        item = get_owned_item(data, item_id)
        new_reports = unread_count(item)
        if new_reports:
            for scan in item["scan_history"]:
                scan["seen"] = True
            save_data(data)
    return render_template(
        "view.html", item=item, item_id=item_id, statuses=STATUSES, new_reports=new_reports
    )


@app.route("/edit/<item_id>", methods=["GET", "POST"])
@login_required
def edit_item(item_id):
    with _data_lock:
        data = load_data()
        item = get_owned_item(data, item_id)
        if request.method == "POST":
            name = clean(request.form.get("item_name"), "item_name")
            if not name:
                flash("Please enter an item name.", "error")
                return render_template("edit.html", item=item, item_id=item_id), 400
            item["item_name"] = name
            item["description"] = clean(request.form.get("description"), "description")
            save_data(data)
            flash("Item updated.", "success")
            return redirect(url_for("view_item", item_id=item_id))
    return render_template("edit.html", item=item, item_id=item_id)


@app.route("/status/<item_id>", methods=["POST"])
@login_required
def update_status(item_id):
    new_status = request.form.get("status")
    if new_status not in STATUSES:
        abort(400)
    with _data_lock:
        data = load_data()
        item = get_owned_item(data, item_id)
        item["status"] = new_status
        save_data(data)
    flash(f"{item['item_name']} marked as {new_status}.", "success")
    next_url = request.form.get("next")
    return redirect(safe_next_url(next_url) if next_url else url_for("view_item", item_id=item_id))


@app.route("/delete/<item_id>", methods=["GET", "POST"])
@login_required
def delete_item(item_id):
    with _data_lock:
        data = load_data()
        item = get_owned_item(data, item_id)
        if request.method == "POST":
            del data["items"][item_id]
            save_data(data)
            return render_template("deleted.html", item_name=item["item_name"])
    return render_template("confirm_delete.html", item=item, item_id=item_id)


def make_qr_png(item_id):
    scan_url = url_for("found_item", item_id=item_id, _external=True)
    qr = qrcode.QRCode(box_size=10, border=4, error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data(scan_url)
    qr.make(fit=True)
    buffer = BytesIO()
    qr.make_image(fill_color="black", back_color="white").save(buffer, format="PNG")
    buffer.seek(0)
    return buffer


@app.route("/demo-qr.png")
def demo_qr():
    """QR code for the home page's demo tag. It points at the home page."""
    qr = qrcode.QRCode(box_size=10, border=2, error_correction=qrcode.constants.ERROR_CORRECT_M)
    qr.add_data(url_for("home", _external=True))
    qr.make(fit=True)
    buffer = BytesIO()
    qr.make_image(fill_color="black", back_color="white").save(buffer, format="PNG")
    buffer.seek(0)
    return send_file(buffer, mimetype="image/png", max_age=86400)


@app.route("/qr/<item_id>")
@login_required
def generate_qr(item_id):
    """QR code image for an item. Add ?download=1 to save it as a file."""
    item = get_owned_item(load_data(), item_id)
    download = request.args.get("download") == "1"
    filename = f"{secure_slug(item['item_name'])}-qr.png"
    return send_file(
        make_qr_png(item_id), mimetype="image/png", as_attachment=download, download_name=filename
    )


def secure_slug(text):
    slug = "".join(c if c.isalnum() else "-" for c in text.lower()).strip("-")
    return slug or "item"


@app.route("/tag/<item_id>")
@login_required
def print_tag(item_id):
    """Printer-friendly tag to stick on the item."""
    item = get_owned_item(load_data(), item_id)
    return render_template("tag.html", item=item, item_id=item_id)


@app.route("/found/<item_id>", methods=["GET", "POST"])
def found_item(item_id):
    """Page shown when someone scans a QR code."""
    with _data_lock:
        data = load_data()
        if item_id not in data["items"]:
            abort(404)
        item = data["items"][item_id]
        # Finders only ever see the owner's first name, never their email.
        owner_first_name = item["owner_name"].split()[0] if item["owner_name"] else "the owner"

        if request.method == "GET":
            return render_template(
                "found.html", item=item, item_id=item_id, owner_first_name=owner_first_name
            )

        location = clean(request.form.get("location"), "location")
        if not location:
            flash("Please tell the owner where you found it.", "error")
            return render_template(
                "found.html", item=item, item_id=item_id, owner_first_name=owner_first_name
            ), 400

        item, scan = record_scan(
            data,
            item_id,
            location=location,
            finder_name=clean(request.form.get("finder_name"), "finder_name"),
            finder_contact=clean(request.form.get("finder_contact"), "finder_contact"),
            message=clean(request.form.get("message"), "message"),
        )
        save_data(data)

    notify_owner(item, scan)
    return render_template(
        "reported.html", owner_first_name=owner_first_name, item=item, finder_name=scan["finder_name"]
    )


@app.route("/dashboard")
def dashboard():
    """Site-wide statistics. Only totals are shown, never personal details."""
    data = load_data()
    items = data["items"].values()
    stats = {
        "total": len(data["items"]),
        "owners": len({i["owner_email"] for i in items}),
        "scans": sum(len(i["scan_history"]) for i in items),
    }
    for status in STATUSES:
        stats[status] = sum(1 for i in items if i["status"] == status)
    reunited = sum(1 for i in items if i["scan_history"])
    stats["reunite_rate"] = round(100 * reunited / stats["total"]) if stats["total"] else 0
    # Items seeded to demo the site are flagged, so the page can say so.
    stats["demo"] = sum(1 for i in items if i.get("demo"))
    return render_template("dashboard.html", stats=stats)


@app.route("/api/scan", methods=["POST"])
def api_scan():
    """JSON API for reporting a found item, e.g. from a scanner app."""
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or not isinstance(payload.get("item_id"), str):
        return jsonify({"success": False, "message": "Send JSON with an item_id."}), 400

    item_id = payload["item_id"]
    with _data_lock:
        data = load_data()
        if item_id not in data["items"]:
            return jsonify({"success": False, "message": "Item not found"}), 404
        item, scan = record_scan(
            data,
            item_id,
            location=clean(str(payload.get("location", "Unknown")), "location"),
            finder_name=clean(str(payload.get("finder_name", "Anonymous")), "finder_name"),
            message=clean(str(payload.get("message", "")), "message"),
        )
        save_data(data)

    notify_owner(item, scan)
    first_name = item["owner_name"].split()[0] if item["owner_name"] else "The owner"
    return jsonify({"success": True, "message": f"{first_name} has been notified!"})


@app.errorhandler(404)
def page_not_found(_error):
    return render_template("not_found.html"), 404


@app.errorhandler(400)
def bad_request(error):
    return render_template("error.html", message=error.description), 400


if __name__ == "__main__":
    app.run(
        host=os.environ.get("HOST", "127.0.0.1"),
        port=int(os.environ.get("PORT", 5000)),
        debug=os.environ.get("FLASK_DEBUG") == "1",
    )
