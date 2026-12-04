"""WSGI entry point for PythonAnywhere (free hosting with permanent storage).

Copy the contents of this file into the WSGI configuration file linked from
the "Web" tab, then change USERNAME and SECRET_KEY below.
"""
import os
import sys

USERNAME = "your-pythonanywhere-username"
PROJECT = f"/home/{USERNAME}/HACS_Final_Code"

os.environ.setdefault("SECRET_KEY", "change-me-to-a-long-random-string")
os.environ.setdefault("DATA_FILE", f"{PROJECT}/items.json")
os.environ.setdefault("TRUST_PROXY", "1")
os.environ.setdefault("HTTPS", "1")

if PROJECT not in sys.path:
    sys.path.insert(0, PROJECT)

from app import app as application  # noqa: E402
