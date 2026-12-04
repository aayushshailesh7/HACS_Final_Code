import json
import re

import pytest

import app as tracker


@pytest.fixture
def client(tmp_path):
    tracker.app.config.update(TESTING=True, DATA_FILE=str(tmp_path / "items.json"))
    with tracker.app.test_client() as client:
        yield client


def csrf(client, path="/register"):
    html = client.get(path).get_data(as_text=True)
    return re.search(r'name="csrf_token" value="([^"]+)"', html).group(1)


def register(client, item="Backpack", email="sam@example.com", password="secret123"):
    return client.post("/register", data={
        "csrf_token": csrf(client),
        "item_name": item,
        "description": "Grey",
        "owner_name": "Sam Rivera",
        "owner_email": email,
        "password": password,
    })


def item_ids(client):
    with open(tracker.app.config["DATA_FILE"]) as f:
        return list(json.load(f)["items"])


def test_all_public_pages_load(client):
    for path in ["/", "/register", "/login", "/dashboard"]:
        assert client.get(path).status_code == 200


def test_register_creates_item_and_logs_in(client):
    response = register(client)
    assert response.status_code == 200
    assert b"Success!" in response.data
    assert client.get("/my-items").status_code == 200
    assert b"Backpack" in client.get("/my-items").data


def test_password_is_hashed(client):
    register(client)
    with open(tracker.app.config["DATA_FILE"]) as f:
        data = json.load(f)
    assert "secret123" not in json.dumps(data)


def test_second_item_with_wrong_password_is_rejected(client):
    register(client)
    client.post("/logout", data={"csrf_token": csrf(client)})
    response = register(client, item="Laptop", password="wrongpass")
    assert response.status_code == 400
    assert len(item_ids(client)) == 1


def test_my_items_requires_login(client):
    response = client.get("/my-items")
    assert response.status_code == 302
    assert "/login" in response.headers["Location"]


def test_login_and_wrong_password(client):
    register(client)
    client.post("/logout", data={"csrf_token": csrf(client)})
    bad = client.post("/login", data={
        "csrf_token": csrf(client, "/login"), "email": "sam@example.com", "password": "nope",
    })
    assert bad.status_code == 401
    good = client.post("/login", data={
        "csrf_token": csrf(client, "/login"), "email": "SAM@example.com", "password": "secret123",
    })
    assert good.status_code == 302


def test_other_users_cannot_see_or_change_items(client):
    register(client)
    item_id = item_ids(client)[0]
    client.post("/logout", data={"csrf_token": csrf(client)})
    register(client, item="Phone", email="other@example.com", password="other123")

    assert client.get(f"/view/{item_id}").status_code == 404
    assert client.get(f"/qr/{item_id}").status_code == 404
    token = csrf(client)
    assert client.post(f"/delete/{item_id}", data={"csrf_token": token}).status_code == 404
    assert client.post(f"/status/{item_id}", data={"csrf_token": token, "status": "lost"}).status_code == 404


def test_post_without_csrf_token_is_rejected(client):
    register(client)
    item_id = item_ids(client)[0]
    assert client.post(f"/delete/{item_id}").status_code == 400
    assert item_ids(client) == [item_id]


def test_finder_flow_hides_owner_email_and_marks_found(client):
    register(client)
    item_id = item_ids(client)[0]
    client.post("/logout", data={"csrf_token": csrf(client)})

    page = client.get(f"/found/{item_id}")
    assert page.status_code == 200
    assert b"sam@example.com" not in page.data
    assert b"Rivera" not in page.data

    reported = client.post(f"/found/{item_id}", data={
        "csrf_token": csrf(client, f"/found/{item_id}"),
        "finder_name": "Alex",
        "location": "Library",
        "message": "At the desk",
    })
    assert reported.status_code == 200
    assert b"sam@example.com" not in reported.data

    client.post("/login", data={
        "csrf_token": csrf(client, "/login"), "email": "sam@example.com", "password": "secret123",
    })
    assert b"1 new report" in client.get("/my-items").data
    view = client.get(f"/view/{item_id}")
    assert b"Library" in view.data and b"Found" in view.data
    assert b"new report" not in client.get("/my-items").data  # marked as seen


def test_status_edit_and_delete(client):
    register(client)
    item_id = item_ids(client)[0]
    token = csrf(client)
    client.post(f"/status/{item_id}", data={"csrf_token": token, "status": "lost"})
    assert b"status-lost" in client.get(f"/view/{item_id}").data

    client.post(f"/edit/{item_id}", data={"csrf_token": token, "item_name": "Blue Backpack", "description": ""})
    assert b"Blue Backpack" in client.get(f"/view/{item_id}").data

    assert client.post(f"/delete/{item_id}", data={"csrf_token": token}).status_code == 200
    assert client.get(f"/found/{item_id}").status_code == 404


def test_qr_code_is_png(client):
    register(client)
    item_id = item_ids(client)[0]
    response = client.get(f"/qr/{item_id}")
    assert response.mimetype == "image/png"
    assert response.data.startswith(b"\x89PNG")
    assert "attachment" in client.get(f"/qr/{item_id}?download=1").headers["Content-Disposition"]


def test_search_and_filter(client):
    register(client)
    token = csrf(client)
    client.post("/register", data={"csrf_token": token, "item_name": "Calculator"})
    assert b"Calculator" not in client.get("/my-items?q=back").data
    assert b"Backpack" in client.get("/my-items?q=back").data


def test_api_scan(client):
    register(client)
    item_id = item_ids(client)[0]
    assert client.post("/api/scan", data="not json").status_code == 400
    assert client.post("/api/scan", json={"item_id": "nope"}).status_code == 404
    response = client.post("/api/scan", json={"item_id": item_id, "location": "Gym"})
    assert response.get_json()["success"] is True
    assert "owner_email" not in response.get_json()


def test_legacy_data_file_is_upgraded(client):
    legacy = {"abc12345": {
        "item_name": "Old Bag", "owner_name": "Sam", "owner_email": "Sam@Example.com",
        "registered": "2025-12-01 02:07", "scan_history": [],
    }}
    with open(tracker.app.config["DATA_FILE"], "w") as f:
        json.dump(legacy, f)
    data = tracker.load_data()
    assert data["items"]["abc12345"]["status"] == "safe"
    assert data["items"]["abc12345"]["owner_email"] == "sam@example.com"
    assert client.get("/found/abc12345").status_code == 200


def test_open_redirect_is_blocked():
    with tracker.app.test_request_context():
        assert tracker.safe_next_url("https://evil.example") == "/my-items"
        assert tracker.safe_next_url("//evil.example") == "/my-items"
        assert tracker.safe_next_url("/view/abc") == "/view/abc"


def test_dashboard_labels_demo_data(client):
    register(client)
    assert b"demo items" not in client.get("/dashboard").data
    with open(tracker.app.config["DATA_FILE"]) as f:
        data = json.load(f)
    data["items"]["demo0001"] = {
        "item_name": "Umbrella", "owner_name": "Demo", "owner_email": "d@demo.tagback.invalid",
        "description": "", "status": "safe", "registered": "2026-01-01 10:00",
        "scan_history": [], "demo": True,
    }
    with open(tracker.app.config["DATA_FILE"], "w") as f:
        json.dump(data, f)
    page = client.get("/dashboard").data
    assert b"Includes 1 demo items" in page
