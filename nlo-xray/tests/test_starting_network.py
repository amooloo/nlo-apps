"""1.12: the starting network (public cephs), tuned to the office's tracings; the average tracing and the lessons
kept clean of a slipped point; a point far from where the others put it called out before confirming."""
import importlib
import io
import os
import sys

import numpy as np
import pytest
import torch
from fastapi.testclient import TestClient
from PIL import Image

from xray import model as M
from xray import shape as SH
from xray import train as T
from xray.landmarks import CODES, TEMPLATE

from test_train import make_store

TAUGHT = ["S", "N", "Or", "Po", "Ar", "PNS", "ANS", "A", "U1A", "U1T", "L1T", "L1A", "B", "Pog", "Gn", "Me", "Go",
          "MOL", "Prn", "Sn", "Ls", "Li", "Pos"]


def to_px(shape, mm=0.1, ox=600, oy=400):
    return {k: (v[0] / mm + ox, -v[1] / mm + oy) for k, v in shape.items()}


def jittered(rng, sd=1.0):
    return {k: np.array(v, float) + rng.normal(0, sd, 2) for k, v in TEMPLATE.items()}


# ------------------------------------------------------------------------------------------ the average tracing

def test_one_slipped_point_does_not_move_the_average():
    rng = np.random.default_rng(3)
    clean = [(to_px(jittered(rng)), "right", 0.1) for _ in range(9)]
    base, _ = SH.mean_shape(clean)
    bad = dict(clean[0][0])
    bad["Ls"] = (bad["Go"][0] - 150, bad["Go"][1] + 80)             # the upper lip point left on the neck, ~10 cm off
    bad["Or"] = (bad["N"][0], bad["N"][1] + 10)                     # orbitale beside nasion
    with_bad, _ = SH.mean_shape([(bad, "right", 0.1)] + clean[1:])
    for c in CODES:
        assert np.hypot(*(with_bad[c] - base[c])) < 1.0, c          # before 1.12: Ls moved by a ninth of 10 cm


def test_a_point_the_whole_office_puts_elsewhere_is_the_offices_average_not_a_slip():
    rng = np.random.default_rng(4)
    tr = []
    for _ in range(8):
        sh = jittered(rng)
        sh["Tr"] = sh["Tr"] + [0, -60.0]          # this office marks the forehead point 6 cm lower than the textbook
        tr.append((to_px(sh), "right", 0.1))
    shape, _ = SH.mean_shape(tr)
    assert abs((shape["Tr"][1] - TEMPLATE["Tr"][1]) + 60.0) < 6.0     # where the office puts it, not the textbook
    assert all(SH.stray_points(p, shape) == {} for p, _, _ in tr)


def test_stray_points_are_named_and_ordinary_tracings_are_not():
    rng = np.random.default_rng(5)
    shape = {c: np.array(v, float) for c, v in TEMPLATE.items()}
    for _ in range(20):                                             # ordinary differences: nothing called out
        assert SH.stray_points(to_px(jittered(rng, 2.0)), shape) == {}
    px = to_px(jittered(rng))
    px["Ls"] = (px["Go"][0] - 100, px["Go"][1] + 50)
    px["Or"] = (px["N"][0], px["N"][1] + 10)
    far = SH.stray_points(px, shape)
    assert set(far) == {"Ls", "Or"} and far["Ls"] > 80 and 25 < far["Or"] < 40
    # works without a calibration and whichever way the face looks
    flipped = {c: (2000 - x, y) for c, (x, y) in px.items()}
    assert set(SH.stray_points(flipped, shape)) == {"Ls", "Or"}
    # the hairline and the neck get more room than a jaw point
    px2 = to_px(jittered(rng))
    px2["Tr"] = (px2["Tr"][0], px2["Tr"][1] - 300)                  # 30 mm higher: a high forehead, not a slip
    assert SH.stray_points(px2, shape) == {}


def test_a_point_the_others_rule_out_is_not_kept_from_the_network():
    shape = {c: np.array(v, float) for c, v in TEMPLATE.items()}
    px = to_px(TEMPLATE)
    raw = {c: dict(x=p[0], y=p[1], conf=0.9) for c, p in px.items()}
    raw["B"] = dict(x=px["C3d"][0], y=px["C3d"][1], conf=0.8)        # B point found on a vertebra
    placed = T.place(raw, shape, set(TAUGHT))
    assert placed["A"]["by"] == "model" and placed["B"]["by"] == "template"
    assert np.hypot(placed["B"]["x"] - px["B"][0], placed["B"]["y"] - px["B"][1]) * 0.1 < 1.0
    assert placed["C3d"]["by"] == "template"                        # not one the network is trusted with
    assert set(placed) == set(CODES)


# ------------------------------------------------------------------------------------------ the starting network

def fake_base(path, seed=0):
    torch.manual_seed(seed)
    net = M.CephNet(len(CODES))
    torch.save(dict(state=net.state_dict(), codes=list(CODES), usable=list(TAUGHT), taught=list(TAUGHT), input=M.INPUT,
                    arch={}, version=0, base=True, source="test cephs", n_train=7, val=dict(mre=1.9, sdr2=70.0)), path)
    return str(path)


@pytest.fixture()
def trainer(tmp_path, monkeypatch):
    monkeypatch.delenv("NLO_XRAY_NO_BASE", raising=False)
    st = make_store(tmp_path, 6)
    tr = T.Trainer(str(tmp_path), st, lambda: {"learning": {"budget_min": 0.01}}, log=lambda m: None,
                   base_path=fake_base(tmp_path / "base.pt"))
    tr.min_steps = 6
    tr.max_tune_steps = 6
    monkeypatch.setattr(T, "TUNE_MIN_CASES", 5)
    return tr


def test_places_points_before_any_tuning(trainer, monkeypatch):
    info = trainer.model_info()
    assert info["base"] and info["version"] == 0 and info["checked_on"] == "public" and info["mre"] == 1.9
    case = trainer.confirmed_cases()[0]
    img = np.asarray(Image.open(trainer.store.image_path(case["id"])).convert("L"))
    assert trainer.place(img)[0] == {}              # this stand-in network knows nothing: no tracing is built on it
    truth = trainer.store.points_px(case)
    monkeypatch.setattr(M.Finder, "predict", lambda self, im, facing=None, everything=False: (
        {c: dict(x=p[0], y=p[1], conf=0.9) for c, p in truth.items()}, case["facing"]))
    placed, facing = trainer.place(img)
    assert set(placed) == set(CODES) and facing in ("left", "right")
    assert all(placed[c]["by"] == "model" for c in TAUGHT)
    assert all(placed[c]["by"] == "template" for c in CODES if c not in TAUGHT)     # never taught: average tracing


def test_the_starting_network_is_judged_on_the_offices_own_tracings(trainer):
    bc = trainer.check_base()
    assert bc["n"] == 6 and bc["mre"] > 0
    # point by point: the network's own point only where it beats the average tracing (a random network: nowhere much)
    for c in bc["usable"]:
        assert c in TAUGHT
    assert trainer.finder.usable == set(bc["usable"]) and len(bc["usable"]) >= 6
    info = trainer.model_info()
    assert info["checked_on"] == "yours" and info["n_val"] == 6 and info["mre"] == bc["mre"]


def test_tuning_is_checked_five_ways_and_must_beat_the_starting_network(trainer, monkeypatch):
    seen = {}
    real = T.Trainer.check_base

    def better_base(self, samples=None):          # a starting network nothing could beat
        out = real(self, samples)
        out["mre"] = 0.01
        return out

    monkeypatch.setattr(T.Trainer, "check_base", better_base)
    res = trainer.train()
    assert res["outcome"] == "rejected" and "did not beat the starting network" in res["message"], res
    assert trainer.finder.ckpt.get("base") and not os.path.exists(trainer.current_path)

    def worse_base(self, samples=None):
        out = real(self, samples)
        out["mre"] = 999.0
        seen["n"] = out["n"]
        return out

    monkeypatch.setattr(T.Trainer, "check_base", worse_base)
    res = trainer.train()
    assert res["outcome"] == "accepted" and "tuned to your 6 confirmed tracings" in res["message"], res
    info = trainer.model_info()
    assert not info["base"] and info["tuned"] and info["version"] == 1 and info["n_val"] == 6 and seen["n"] == 6
    assert res["new"]["n_points"] == sum(len(trainer.lesson_points(c)) for c in trainer.confirmed_cases())   # every tracing a test once
    assert trainer.status()["previous"] == ["the starting network"]
    assert trainer.rollback() and trainer.model_info()["base"]            # back to the starting network
    assert not trainer.rollback()


def test_fewer_tracings_than_needed_checks_but_does_not_tune(trainer, monkeypatch):
    monkeypatch.setattr(T, "TUNE_MIN_CASES", 50)
    res = trainer.train()
    assert res["outcome"] == "waiting" and "starting network" in res["message"] and "6 so far" in res["message"]
    assert res["base"]["n"] == 6 and trainer.base_check()["n"] == 6


def test_a_slipped_point_is_not_a_lesson(trainer):
    case = trainer.confirmed_cases()[0]
    go = case["landmarks"]["Go"]
    case["landmarks"]["Ls"] = dict(x=go["x"] - 300, y=go["y"] + 150, by="doctor")
    case["confirmed_at"] = "2026-12-01T09:00:00"
    trainer.store.save(case)
    assert set(trainer.strays(case)) == {"Ls"}
    assert "Ls" not in trainer.lesson_points(case) and "Go" in trainer.lesson_points(case)
    case["stray_ok"] = ["Ls"]                                             # he looked: it is where he wants it
    assert trainer.strays(case) == {} and "Ls" in trainer.lesson_points(case)
    res = trainer.train()
    assert res["left_out"] == {case["id"]: ["Ls"]}


def test_from_scratch_uses_the_whole_time_budget(tmp_path):
    """Before 1.12 a round was capped at 120 steps a tracing: 12 x-rays stopped after 11 of their 90 minutes."""
    st = make_store(tmp_path, 4)
    tr = T.Trainer(str(tmp_path), st, lambda: {}, log=lambda m: None, base_path=None)
    tr.min_steps = 4
    planned = []
    real = tr._run

    def spy(train, codes, steps, **kw):
        planned.append(steps(0.5))          # half a second a step
        return real(train, codes, 4, **kw)

    tr._run = spy
    samples = [tr._sample(c) for c in tr.confirmed_cases()]
    tr._fit(samples[1:], samples[:1], CODES, budget_s=90 * 60)
    assert planned == [T.MAX_SCRATCH_STEPS]                                # 10800 steps would fit: the ceiling, not 480


# ------------------------------------------------------------------------------------------ in the app

@pytest.fixture()
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("NLO_XRAY_DATA", str(tmp_path))
    monkeypatch.setenv("NLO_XRAY_NO_NIGHTLY", "1")
    sys.modules.pop("app.server", None)
    srv = importlib.import_module("app.server")
    with TestClient(srv.app) as c:
        c.srv = srv
        yield c
    sys.modules.pop("app.server", None)


def _traced(client, seed=0, confirm=True, move=None):
    from synth import render
    a, pts, facing, _ = render(np.random.default_rng(seed), 900, 1100)
    buf = io.BytesIO()
    Image.fromarray(a).save(buf, format="PNG")
    cid = client.post("/api/cases", files=[("files", (f"x{seed}.png", buf.getvalue(), "image/png"))]).json()[0]["id"]
    pts = dict(pts)
    for c, d in (move or {}).items():
        pts[c] = (pts[c][0] + d[0], pts[c][1] + d[1])
    client.patch(f"/api/cases/{cid}", json={"patient": {"name": f"Doe, Jane{seed}", "dob": "2013-01-02", "sex": "F"},
                                            "details_confirmed": True, "calibration": {"mm_per_px": 0.24, "source": "set by hand"},
                                            "landmarks": {c: {"x": v[0], "y": v[1], "by": "doctor"} for c, v in pts.items()}})
    r = client.patch(f"/api/cases/{cid}", json={"status": "confirmed"}) if confirm else None
    return cid, pts, r


def test_confirming_with_a_slipped_point_takes_a_second_yes(client):
    for seed in (1, 2, 3):
        assert _traced(client, seed)[2].status_code == 200
    cid, pts, _ = _traced(client, 4, confirm=False, move={"Ls": (-300, 0)})        # 7 cm behind the lips
    a = client.get(f"/api/cases/{cid}").json()["analysis"]
    assert [q["code"] for q in a["stray"]] == ["Ls"] and a["stray"][0]["mm"] > 60
    r = client.patch(f"/api/cases/{cid}", json={"status": "confirmed"})
    assert r.status_code == 409 and "Check Ls" in r.json()["detail"]
    assert client.get("/api/status").json()["to_check"] == 0                       # nothing confirmed with it yet
    # moving it back: confirms without a question
    r = client.patch(f"/api/cases/{cid}", json={"landmarks": {"Ls": {"x": pts["Ls"][0] + 300, "y": pts["Ls"][1], "by": "doctor"}}})
    assert r.json()["analysis"]["stray"] == []
    assert client.patch(f"/api/cases/{cid}", json={"status": "confirmed"}).status_code == 200
    # confirmed anyway ("it is right"): it stands, counts as a lesson, and is not asked about again
    cid2, pts2, _ = _traced(client, 5, confirm=False, move={"Ls": (0, -300)})
    r = client.patch(f"/api/cases/{cid2}", json={"status": "confirmed", "force": True})
    assert r.status_code == 200 and r.json()["case"]["stray_ok"] == ["Ls"] and r.json()["analysis"]["stray"] == []
    assert client.get("/api/status").json()["to_check"] == 0
    # ... until it is moved again: then it is judged afresh
    r = client.patch(f"/api/cases/{cid2}", json={"landmarks": {"Ls": {"x": pts2["Ls"][0] - 5, "y": pts2["Ls"][1], "by": "doctor"}}}).json()
    assert r["case"]["stray_ok"] == [] and [q["code"] for q in r["analysis"]["stray"]] == ["Ls"]
    st = client.get("/api/status").json()
    assert st["to_check"] == 1
    row = client.get("/api/model").json()["to_check"][0]
    assert row["id"] == cid2 and row["points"][0]["code"] == "Ls"


def test_the_app_places_points_from_the_first_x_ray_with_the_starting_network(tmp_path, monkeypatch):
    monkeypatch.setenv("NLO_XRAY_DATA", str(tmp_path))
    monkeypatch.setenv("NLO_XRAY_NO_NIGHTLY", "1")
    monkeypatch.delenv("NLO_XRAY_NO_BASE", raising=False)
    monkeypatch.setattr(T, "BASE_PATH", fake_base(tmp_path / "base.pt"))
    sys.modules.pop("app.server", None)
    srv = importlib.import_module("app.server")
    srv.TRAINER.__init__(srv.DATA, srv.STORE, srv.load_settings, log=lambda m: None, base_path=T.BASE_PATH)
    try:
        with TestClient(srv.app) as client:
            st = client.get("/api/status").json()
            assert st["model"]["base"] and st["min_cases"] == T.TUNE_MIN_CASES and st["learning"]["has_base"]
            from synth import render
            a, pts, facing, _ = render(np.random.default_rng(0), 900, 1100)
            buf = io.BytesIO()
            Image.fromarray(a).save(buf, format="PNG")
            cid = client.post("/api/cases", files=[("files", ("x.png", buf.getvalue(), "image/png"))]).json()[0]["id"]
            r = client.post(f"/api/cases/{cid}/auto")            # the stand-in network knows nothing
            assert r.status_code == 409 and "S, N and Me" in r.json()["detail"]
            monkeypatch.setattr(M.Finder, "predict", lambda self, im, f=None, everything=False: (
                {c: dict(x=p[0], y=p[1], conf=0.9) for c, p in pts.items()}, facing))
            r = client.post(f"/api/cases/{cid}/auto")
            assert r.status_code == 200, r.text
            case = r.json()["case"]
            assert set(case["landmarks"]) == set(CODES) and case["model_version"] == 0
            assert "starting network" in case["history"][-1]["what"]
            m = client.get("/api/model").json()
            assert m["model"]["base"] and m["base_check"] is None and m["to_check"] == []
    finally:
        sys.modules.pop("app.server", None)
