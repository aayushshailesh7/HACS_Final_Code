

from flask import Flask, render_template, request, jsonify, send_file, redirect, url_for
import qrcode
import json
import os
from datetime import datetime
from io import BytesIO
import uuid

app = Flask(__name__)

DATA_FILE = "items.json"

def load_items():
    """Load items from JSON file"""
    if os.path.exists(DATA_FILE):
        with open(DATA_FILE, "r") as f:
            return json.load(f)
    return {}

def save_items(items):
    """Save items to JSON file"""
    with open(DATA_FILE, "w") as f:
        json.dump(items, f, indent=2)

def get_stats():
    """Calculate statistics from all items"""
    items = load_items()
    total = len(items)
    safe = sum(1 for i in items.values() if i.get("status", "safe") == "safe")
    lost = sum(1 for i in items.values() if i.get("status") == "lost")
    found = sum(1 for i in items.values() if i.get("status") == "found")
    total_scans = sum(len(i.get("scan_history", [])) for i in items.values())
    return {"total": total, "safe": safe, "lost": lost, "found": found, "scans": total_scans}

@app.route("/")
def home():
    """Home page with options"""
    return render_template("index.html")

@app.route("/register", methods=["GET", "POST"])
def register():
    """Register a new item and generate QR code"""
    if request.method == "POST":
        item_name = request.form.get("item_name")
        owner_name = request.form.get("owner_name")
        owner_email = request.form.get("owner_email")
        description = request.form.get("description", "")
        
        item_id = str(uuid.uuid4())[:8]
        
        items = load_items()
        items[item_id] = {
            "item_name": item_name,
            "owner_name": owner_name,
            "owner_email": owner_email,
            "description": description,
            "status": "safe",
            "registered": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "scan_history": []
        }
        save_items(items)
        
        return render_template("success.html", item_id=item_id, item_name=item_name)
    
    return render_template("register.html")

@app.route("/qr/<item_id>")
def generate_qr(item_id):
    """Generate and return QR code image for an item"""
    scan_url = request.host_url + "found/" + item_id
    
    qr = qrcode.QRCode(version=1, box_size=10, border=4)
    qr.add_data(scan_url)
    qr.make(fit=True)
    
    img = qr.make_image(fill_color="black", back_color="white")
    
    buffer = BytesIO()
    img.save(buffer, format="PNG")
    buffer.seek(0)
    
    return send_file(buffer, mimetype="image/png")

@app.route("/found/<item_id>", methods=["GET", "POST"])
def found_item(item_id):
    """Page shown when someone scans a QR code (found an item)"""
    items = load_items()
    
    if item_id not in items:
        return render_template("not_found.html")
    
    item = items[item_id]
    
    if request.method == "POST":
        location = request.form.get("location", "Not provided")
        finder_name = request.form.get("finder_name", "Anonymous")
        finder_message = request.form.get("message", "")
        
        scan_record = {
            "time": datetime.now().strftime("%Y-%m-%d %H:%M"),
            "location": location,
            "finder_name": finder_name,
            "message": finder_message
        }
        items[item_id]["scan_history"].append(scan_record)
        items[item_id]["status"] = "found"
        save_items(items)
        
        print(f"\n{'='*40}")
        print(f"  ITEM FOUND NOTIFICATION")
        print(f"{'='*40}")
        print(f"  Item: {item['item_name']}")
        print(f"  Owner: {item['owner_name']} ({item['owner_email']})")
        print(f"  Found by: {finder_name}")
        print(f"  Location: {location}")
        print(f"  Time: {scan_record['time']}")
        if finder_message:
            print(f"  Message: {finder_message}")
        print(f"{'='*40}\n")
        
        return render_template("reported.html", item=item, finder_name=finder_name)
    
    return render_template("found.html", item=item, item_id=item_id)

@app.route("/my-items", methods=["GET", "POST"])
def my_items():
    """Login page - enter email to see your items"""
    if request.method == "POST":
        email = request.form.get("email", "").lower().strip()
        items = load_items()
        
        user_items = []
        for item_id, item in items.items():
            if item["owner_email"].lower() == email:
                user_items.append({"id": item_id, **item})
        
        stats = {
            "total": len(user_items),
            "safe": sum(1 for i in user_items if i.get("status", "safe") == "safe"),
            "lost": sum(1 for i in user_items if i.get("status") == "lost"),
            "found": sum(1 for i in user_items if i.get("status") == "found")
        }
        
        return render_template("my_items.html", items=user_items, email=email, stats=stats)
    
    return render_template("login.html")

@app.route("/view/<item_id>")
def view_item(item_id):
    """View details and history of an item"""
    items = load_items()
    
    if item_id not in items:
        return render_template("not_found.html")
    
    item = items[item_id]
    return render_template("view.html", item=item, item_id=item_id)

@app.route("/status/<item_id>/<new_status>")
def update_status(item_id, new_status):
    """Update item status (safe, lost, found)"""
    if new_status not in ["safe", "lost", "found"]:
        return redirect(url_for("home"))
    
    items = load_items()
    
    if item_id not in items:
        return render_template("not_found.html")
    
    items[item_id]["status"] = new_status
    save_items(items)
    
    return redirect(url_for("view_item", item_id=item_id))

@app.route("/delete/<item_id>", methods=["GET", "POST"])
def delete_item(item_id):
    """Delete an item"""
    items = load_items()
    
    if item_id not in items:
        return render_template("not_found.html")
    
    item = items[item_id]
    
    if request.method == "POST":
        del items[item_id]
        save_items(items)
        return render_template("deleted.html", item_name=item["item_name"])
    
    return render_template("confirm_delete.html", item=item, item_id=item_id)

@app.route("/dashboard")
def dashboard():
    """Dashboard showing all statistics"""
    items = load_items()
    stats = get_stats()
    
    recent_scans = []
    for item_id, item in items.items():
        for scan in item.get("scan_history", []):
            recent_scans.append({
                "item_name": item["item_name"],
                "item_id": item_id,
                **scan
            })
    
    recent_scans.sort(key=lambda x: x["time"], reverse=True)
    recent_scans = recent_scans[:10]
    
    return render_template("dashboard.html", stats=stats, recent_scans=recent_scans)

@app.route("/api/scan", methods=["POST"])
def api_scan():
    """API endpoint for scanning QR codes (returns JSON)"""
    data = request.get_json()
    item_id = data.get("item_id")
    location = data.get("location", "Unknown")
    
    items = load_items()
    
    if item_id not in items:
        return jsonify({"success": False, "message": "Item not found"})
    
    item = items[item_id]
    scan_record = {
        "time": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "location": location
    }
    items[item_id]["scan_history"].append(scan_record)
    items[item_id]["status"] = "found"
    save_items(items)
    
    return jsonify({
        "success": True,
        "message": f"Owner {item['owner_name']} has been notified!",
        "owner_email": item["owner_email"]
    })

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000, debug=True)
