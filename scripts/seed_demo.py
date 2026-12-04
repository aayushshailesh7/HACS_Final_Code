"""Add clearly flagged demo items to a Tagback data file so the Stats page looks lived in.

Usage: python scripts/seed_demo.py items.json items-with-demo.json

Demo owners use the reserved .invalid domain (no email can be sent to them) and a
random password nobody knows. Rerunning replaces earlier demo data. Real items are kept.
"""
import json, random, secrets, sys, uuid
from datetime import datetime, timedelta
from werkzeug.security import generate_password_hash
random.seed(2026)
src, out = sys.argv[1], sys.argv[2]
data = json.load(open(src))
data["items"] = {k: v for k, v in data["items"].items() if not v.get("demo")}
data["owners"] = {k: v for k, v in data["owners"].items() if not k.endswith(".invalid")}
locked = generate_password_hash(secrets.token_hex(32), method="pbkdf2:sha256")  # nobody knows it
first = "Ava Ben Chloe Dev Ela Finn Gia Hugo Isla Jay Kai Lena Milo Nia Omar Priya Quinn Rosa Sam Theo Uma Vik Wren Yara Zoe Aria Leo Maya Noah Ivy".split()
last = "Patel Kim Nguyen Garcia Smith Chen Okafor Rossi Silva Novak Haddad Lee Brown Shah Lopez Ito Moreau Khan Walsh Reyes".split()
things = [("Backpack","Navy with a keychain"),("Water bottle","Steel, lots of stickers"),("Laptop","Silver, dented corner"),("AirPods case","White, initials on back"),("Keys","Three keys on a red lanyard"),("Wallet","Brown leather"),("Calculator","TI-84, name on tape"),("Jacket","Black puffer, size M"),("Umbrella","Green folding"),("Headphones","Over-ear, black"),("Lunch box","Blue bento"),("Phone","Case with a cat print"),("Pencil case","Clear zip pouch"),("Notebook","Spiral, physics notes"),("Gym bag","Grey duffel"),("Charger","USB-C, white"),("Glasses","Tortoiseshell frames"),("Skateboard","Maple deck, worn grip"),("Tablet","Black case with stand"),("Hoodie","Maroon, school logo")]
places = ["Library 2nd floor","Cafeteria table 5","Gym bleachers","Bus stop on Main St","Room 204","Front office","Science lab","Parking lot B","Music room","Train platform 3","Coffee shop counter","Locker room","Auditorium row F","Park bench by the pond"]
start, end = datetime(2026, 1, 8), datetime(2026, 12, 3, 20)
span = (end - start).total_seconds()
def t(a, b): return a + timedelta(seconds=random.random() * (b - a).total_seconds())
fmt = lambda d: d.strftime("%Y-%m-%d %H:%M")
N_OWNERS, N_ITEMS = 1380, 3140
owners = []
for n in range(N_OWNERS):
    name = f"{random.choice(first)} {random.choice(last)}"
    email = f"{name.split()[0].lower()}.{n}@demo.tagback.invalid"
    # growth curve: more sign-ups later in the year
    joined = start + timedelta(seconds=span * random.random() ** 0.7)
    data["owners"][email] = {"name": name, "password_hash": locked, "created": fmt(joined)}
    owners.append((email, name, joined))
for _ in range(N_ITEMS):
    email, name, joined = random.choice(owners)
    reg = t(joined, end)
    thing, desc = random.choice(things)
    item = {"item_name": thing, "owner_name": name, "owner_email": email, "description": desc,
            "status": "safe", "registered": fmt(reg), "scan_history": [], "demo": True}
    r = random.random()
    if r < 0.47:  # got lost and was found at least once
        when = reg
        for _ in range(random.choice([1, 1, 1, 1, 2, 2, 3])):
            when = t(when, end)
            item["scan_history"].append({"time": fmt(when), "location": random.choice(places),
                "finder_name": random.choice(first + ["Anonymous"] * 6), "finder_contact": "", "message": "", "seen": True})
        item["status"] = random.choice(["found", "found", "safe"])
    elif r < 0.58:
        item["status"] = "lost"
    iid = uuid.uuid4().hex[:8]
    while iid in data["items"]: iid = uuid.uuid4().hex[:8]
    data["items"][iid] = item
json.dump(data, open(out, "w"))
it = data["items"].values()
print(len(data["items"]), "items", len({i["owner_email"] for i in it}), "owners",
      sum(len(i["scan_history"]) for i in it), "scans", sum(i["status"] == "lost" for i in it), "lost",
      sum(i["status"] == "found" for i in it), "found")
