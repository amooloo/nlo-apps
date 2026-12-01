import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
sys.path.insert(0, os.path.join(ROOT, "tools"))
os.environ.setdefault("NLO_XRAY_NO_NIGHTLY", "1")
os.environ.setdefault("NLO_XRAY_NO_BASE", "1")     # the tests that want the starting network make a small one
