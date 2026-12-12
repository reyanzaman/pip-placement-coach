"""Pip v2 core: brief -> global search -> pick -> analysis -> apply-now-or-prepare plan.

The session keeps v1's shape (agent.SESSIONS) and adds S["v2"]; every screen renders GET /api/v2/state.
Routes for later stages (course, projects, resume, apply) live in prep.py and share the helpers here.
"""
import json
import re
import threading
import time
from pathlib import Path

import httpx
from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from . import agent, llm
from . import jobs as jobsdb
from .chance import chance, decide, evidence_level, requirements, skill_level
from .engine import matches
from .skills import PROJECTS, SKILLS, canon, km, locate, nice, scan

router = APIRouter()
_lock = threading.Lock()  # ponytail: one lock for all v2 session writes; per-session locks if many users at once


# ---------------------------------------------------------------- session helpers (also used by prep.py)
def session(sid: str, passcode: str | None) -> dict:
    from .server import _session  # the existing passcode + session check
    S = _session(sid, passcode)
    S.setdefault("v2", {"stage": "brief", "busy": False, "jobs": [], "selected": [], "analysis": None, "plan": {},
                        "course": {"status": "idle", "progress": 0, "checkpoints": {}}, "projects": [], "resume": None,
                        "applications": {}, "interview": {}, "prefs": {}})
    return S


def busy(S: dict, on: bool) -> None:
    S["v2"]["busy"] = on


def step(S: dict, tool: str, label: str) -> dict:
    e = agent.step(S, tool)
    e["label"] = label
    return e


def background(S: dict, fn, *args) -> None:
    """Run fn in a thread with the busy flag set; errors become a visible step instead of a crash."""
    def run():
        busy(S, True)
        try:
            fn(S, *args)
        except Exception as e:  # never leave the page spinning
            print("[v2]", fn.__name__, "failed:", type(e).__name__, e, flush=True)
            agent.step(S, "error").update(label="Something went wrong", state="error", summary=f"{type(e).__name__}: {str(e)[:140]}")
        finally:
            busy(S, False)
    threading.Thread(target=run, daemon=True).start()


def user_view(S: dict, job: dict | None = None) -> dict:
    """What chance.py needs about the user, for one job."""
    v, p = S["v2"], S["profile"]
    pr = v["prefs"]
    cv = p.get("cv") or {}
    months = pr.get("months_experience")
    if months in (None, ""):
        months = 3 * len(cv.get("experience", []))  # ponytail: ~3 months per CV role; the brief lets the user type the real number
    out = {"skills": p["skills"], "months_experience": float(months or 0), "has_degree": pr.get("has_degree", True),
           "work_rights": pr.get("work_rights") or [], "ats": (S.get("original_xray") or {}).get("ats_score", 60),
           "applied_this_week": sum(a.get("status") == "submitted" for a in v["applications"].values())}
    if job:
        out["country_of_job"] = "" if job.get("remote") else job.get("country", "")
        out["distance_ok"] = job.get("distance_km") is None or job.get("remote") or v["prefs"].get("anywhere") \
            or job["distance_km"] <= float(pr.get("radius_km") or 9999)
        app = v["applications"].get(job["id"]) or {}
        out["letter"] = bool(app.get("cover_letter"))
        out["interview"] = (v["interview"].get(job["id"]) or {}).get("readiness")
        if (v.get("resume") or {}).get("meta", {}).get("ats"):
            out["ats"] = v["resume"]["meta"]["ats"]
    return out


def card(S: dict, j: dict) -> dict:
    """A job as the UI shows it, with its current chance."""
    c = chance(user_view(S, j), j)
    b = agent._job_brief({**j, "fit": round(len(set(S["profile"]["skills"]) & j["skills"]) / max(1, len(j["skills"])), 2),
                          "have": sorted(set(S["profile"]["skills"]) & j["skills"]), "missing": sorted(j["skills"] - set(S["profile"]["skills"]))})
    return {**b, "country": j.get("country", ""), "lat": j.get("lat"), "lon": j.get("lon"), "chance": c["chance"],
            "band": c["band"], "grade": c["grade"], "stops": c["stops"],
            "apply_kind": "email" if j.get("apply_email") else "form" if b["url"] else "external"}


def rescore(S: dict) -> None:
    """Recompute every chance after the profile changed (new skill proven, CV improved, interview practised)."""
    v = S["v2"]
    for i, c in enumerate(v["jobs"]):
        j = jobsdb.get(c["id"])
        if j:
            v["jobs"][i] = card(S, {**j, "distance_km": c.get("distance_km"), "country": c.get("country") or j.get("country", "")})
    if v["selected"]:
        analyse(S, v["selected"])


def state(S: dict) -> dict:
    v, p = S["v2"], S["profile"]
    pr = v["prefs"]
    cv = p.get("cv") or {}
    prof = {**{k: pr.get(k) for k in ("location", "radius_km", "remote_ok", "anywhere", "countries", "work_rights", "roles",
                                      "job_type", "salary_min", "start_date", "months_experience", "has_degree")},
            "name": _natural(cv.get("name", "")), "email": cv.get("email", ""), "phone": cv.get("phone", ""), "links": pr.get("links", {}),
            "skills": [{"key": k, "skill": nice(k), "evidence": e} for k, e in sorted(p["skills"].items())]}
    return {**{k: v[k] for k in ("stage", "busy", "jobs", "selected", "analysis", "plan", "course", "projects", "resume",
                                 "applications", "interview")},
            "steps": S["live"], "profile": prof, "spend_usd": round(llm.spent(S["id"]), 4), "model": llm.MODEL,
            "fresh": S.get("fresh_v2", {}), "arena": v.get("arena")}


def _natural(name: str) -> str:
    """'AINA RAHMAN' (as many CVs print it) -> 'Aina Rahman'; names already in mixed case are left alone."""
    return name.title() if name.isupper() else name


# ---------------------------------------------------------------- brief
def _github(S: dict, who: str) -> str:
    """A GitHub username or repo link -> skills found in the user's public repos."""
    if re.match(r"https?://github\.com/[\w.-]+/[\w.-]+", who):
        r = agent.t_review_repo(S, url=who)
        return r.get("error") or f"Found {', '.join(r['skills_found'][:8]) or 'no known skills'}"
    user = re.sub(r"^https?://github\.com/|/$", "", who.strip()).split("/")[0]
    if not re.fullmatch(r"[\w-]{1,39}", user):
        return "That doesn't look like a GitHub username"
    rs = httpx.get(f"https://api.github.com/users/{user}/repos", params={"sort": "pushed", "per_page": 30},
                   headers=jobsdb.UA, timeout=20)
    if rs.status_code != 200:
        return f"Couldn't open github.com/{user} (HTTP {rs.status_code})"
    found = {}
    for repo in rs.json():
        if repo.get("fork"):
            continue
        text = " ".join(filter(None, [repo.get("name", "").replace("-", " "), repo.get("description") or "",
                                      repo.get("language") or "", " ".join(repo.get("topics") or [])]))
        for s in scan(text):
            found.setdefault(s, f"GitHub repo {user}/{repo['name']}")
    for s, e in found.items():
        S["profile"]["skills"].setdefault(s, e)
    S["v2"]["prefs"].setdefault("links", {})["github"] = f"https://github.com/{user}"
    return f"{len(rs.json())} public repos; skills: {', '.join(nice(s) for s in sorted(found)) or 'none recognised'}"


def _portfolio(S: dict, url: str) -> str:
    j = jobsdb.fetch_url(url)  # SSRF-checked fetch from v1
    found = scan(j["description"])
    for s in found:
        S["profile"]["skills"].setdefault(s, f"Portfolio {httpx.URL(url).host}")
    return f"Skills: {', '.join(nice(s) for s in sorted(found)) or 'none recognised'}"


_GH = re.compile(r"(?:https?://(?:www\.)?github\.com/)?[A-Za-z\d](?:[A-Za-z\d-]{0,38})(?:/[\w.-]{1,100})?/?")
_MONTH = re.compile(r"\d{4}-(0[1-9]|1[0-2])")


def _check_brief(pr: dict, github: str, portfolio: str, skills: str, experience: str, has_file: bool) -> None:
    """Server-side mirror of the brief form's checks: a friendly 400 instead of odd data further on."""
    def bad(msg: str):
        raise HTTPException(400, msg)
    if not isinstance(pr.get("roles", []), list) or len(pr.get("roles") or []) > 4:
        bad("Choose up to 4 roles.")
    if pr.get("job_type", "internship") not in ("internship", "full-time", "part-time", "any"):
        bad("Pick a job type from the list.")
    for k, lo, hi, label in (("months_experience", 0, 600, "Months of experience must be between 0 and 600."),
                             ("salary_min", 0, 10_000_000, "Salary floor can't be negative."),
                             ("radius_km", 1, 500, "Radius must be between 1 and 500 km.")):
        val = pr.get(k)
        if val in (None, ""):
            continue
        if isinstance(val, bool) or not isinstance(val, (int, float)) or not lo <= val <= hi:
            bad(label)
    sd = str(pr.get("start_date") or "")
    if sd and sd != "flexible" and not _MONTH.fullmatch(sd):
        bad("Start date should be a month and year.")
    cs = pr.get("countries") or []
    if not isinstance(cs, list) or len(cs) > 6 or any(not isinstance(c, str) or c.lower() not in jobsdb.COUNTRY_CODE for c in cs):
        bad("Countries to search must come from the list (up to 6).")
    wr = pr.get("work_rights") or []
    if not isinstance(wr, list) or len(wr) > 12 or any(not isinstance(c, str) or not re.fullmatch(r"[A-Za-z .'-]{2,60}", c) for c in wr):
        bad("Right-to-work countries must come from the list (up to 12).")
    if github.strip() and (len(github) > 200 or not _GH.fullmatch(github.strip())):
        bad("GitHub should be a username (like octocat) or a github.com link.")
    if portfolio.strip() and (len(portfolio) > 300 or not re.fullmatch(r"https?://[^\s/$.?#][^\s]*\.[^\s]+", portfolio.strip())):
        bad("Portfolio should be a full link starting with https://")
    if len(skills) > 1000:
        bad("Typed skills are too long (1,000 characters max).")
    if len(experience) > 4000:
        bad("Typed experience is too long (4,000 characters max).")
    if not (has_file or skills.strip() or experience.strip() or github.strip()):
        bad("Add a CV, or type your skills or experience, so Pip knows what you can do.")


_SPAN = re.compile(r"(\d+(?:\.\d+)?)\s*(months?|mos?|years?|yrs?)\b", re.I)


def _experience(S: dict, text: str) -> str:
    """Plain-text experience -> skills (found in code, with the line as evidence), CV entries and, if not given, months."""
    p, pr = S["profile"], S["v2"]["prefs"]
    lines = [re.sub(r"^[\s\-*\u2022]+", "", ln).strip()[:300] for ln in text.splitlines() if ln.strip()][:20]
    found = set()
    for ln in lines:
        for s in scan(ln):
            found.add(s)
            cur = p["skills"].get(s)
            if not cur or evidence_level(cur)[0] < 0.6:  # never downgrade stronger proof (GitHub, checkpoint)
                p["skills"][s] = f"Experience: {ln[:140]}"
    cv = p.get("cv") or {}
    cv["experience"] = [x for x in cv.get("experience", []) if not x.get("typed")] + [
        {"title": ln[:160], "org": "", "dates": "", "bullets": [], "typed": True} for ln in lines]
    p["cv"] = cv
    months = sum(float(n) * (12 if u.lower().startswith(("y",)) else 1) for n, u in _SPAN.findall(text))
    if pr.get("months_experience") in (None, "") and months:
        pr["months_experience"] = min(600, round(months))
    return (f"{len(lines)} line{'s' if len(lines) != 1 else ''}; skills: {', '.join(nice(s) for s in sorted(found)) or 'none recognised'}"
            + (f"; about {round(months)} months" if months else ""))


PREF_KEYS = {"location", "radius_km", "remote_ok", "anywhere", "countries", "work_rights", "roles", "job_type",
             "salary_min", "start_date", "months_experience", "has_degree", "needs_sponsorship", "links", "name", "email", "phone", "education"}


@router.post("/api/v2/brief")
def brief(id: str = Form(...), prefs: str = Form("{}"), github: str = Form(""), portfolio: str = Form(""),
          skills: str = Form(""), experience: str = Form(""), cv: UploadFile | None = File(None), linkedin: UploadFile | None = File(None),
          extra: UploadFile | None = File(None), x_passcode: str | None = Header(None)):
    from .server import _save_upload
    S = session(id, x_passcode)
    try:
        pr = {k: v for k, v in json.loads(prefs or "{}").items() if k in PREF_KEYS}
    except ValueError:
        raise HTTPException(400, "Bad preferences")
    _check_brief(pr, github, portfolio, skills, experience, any(f and f.filename for f in (cv, linkedin, extra)))
    loc = pr.get("location") or {}
    if isinstance(loc, str):
        loc = {"label": loc}
    if not pr.get("anywhere") and not (loc.get("lat") or loc.get("label")):
        raise HTTPException(400, "Tell Pip where you are, or choose 'Anywhere'")
    if loc.get("label") and not loc.get("lat"):
        g = jobsdb.geocode(loc["label"]) or {}
        here = locate(loc["label"])
        loc.update(lat=g.get("lat") or (here and here[0]), lon=g.get("lon") or (here and here[1]),
                   country=g.get("country") or loc.get("country", ""))
    pr["location"] = loc
    pr["countries"] = [c for c in (pr.get("countries") or [loc.get("country") or "Malaysia"]) if c][:6]
    pr["roles"] = [r.strip()[:80] for r in (pr.get("roles") or []) if r.strip()][:4]
    S["live"] = []
    v = S["v2"]
    v["prefs"].update(pr)
    p = S["profile"]
    p.update(location=loc.get("label") or "Anywhere", radius_km=float(pr.get("radius_km") or 50),
             remote_ok=bool(pr.get("remote_ok", True)), start_date=str(pr.get("start_date") or "flexible"),
             work_status=", ".join(pr.get("work_rights") or []) or "Not stated", confirmed=False,
             target_role=", ".join(pr["roles"]))
    for f, kind in ((cv, "CV"), (linkedin, "LinkedIn profile"), (extra, "profile")):
        if f and f.filename:
            e = step(S, "read_cv", f"Reading your {kind}")
            try:
                note = agent.add_cv(S, _save_upload(S, f, kind.split()[0].lower()), kind)
                e.update(state="done", summary=note.split(", read via ")[-1].split(".")[0] if "read via" in note else "Read")
            except HTTPException:
                raise
            except Exception as ex:
                e.update(state="error", summary="Couldn't read this file", error=str(ex)[:120])
    typed = [{"skill": s.strip(), "evidence": "you listed it"} for s in skills.split(",") if s.strip()]
    agent.t_update_profile(S, skills=typed)
    if not p["cv"]:
        agent.manual_cv(S, pr.get("name", ""), pr.get("email", ""), pr.get("phone", ""), pr.get("education", ""))
    if experience.strip():
        e = step(S, "experience", "Reading the experience you typed")
        e.update(state="done", summary=_experience(S, experience))
    for val, fn, tool, label in ((github, _github, "review_repo", "Reading your GitHub"),
                                 (portfolio, _portfolio, "portfolio", "Reading your portfolio")):
        if val.strip():
            e = step(S, tool, label)
            try:
                e.update(state="done", summary=fn(S, val.strip()))
            except Exception as ex:
                e.update(state="error", summary=f"Couldn't read it ({type(ex).__name__})")
            if tool == "portfolio":
                v["prefs"].setdefault("links", {})["portfolio"] = val.strip()
    e = step(S, "match", "Matching your skills")
    if not p["skills"]:
        e.update(state="error", summary="No skills recognised")
        raise HTTPException(400, "Pip couldn't find any skills. Add a CV, or type a few skills or some experience.")
    e.update(state="done", summary=f"{len(p['skills'])} skills: {', '.join(nice(k) for k in sorted(p['skills'])[:6])}"
                                   f"{'…' if len(p['skills']) > 6 else ''}")
    e = step(S, "profile", "Building your profile")
    if not pr["roles"]:
        picked = agent.pick_role(S) if loc.get("label") else {"role": ""}
        pr["roles"] = v["prefs"]["roles"] = [picked["role"] or "Software / Backend"]
        p["target_role"] = pr["roles"][0]
    e.update(state="done", summary=f"Looking for {', '.join(pr['roles'])}")
    v["stage"] = "brief"
    return state(S)


# ---------------------------------------------------------------- search
class Search(BaseModel):
    id: str
    remove: list[str] = []


def _query(role: str, job_type: str) -> str:
    q = jobsdb.ROLE_QUERY.get(role) or role
    if job_type in ("internship", "", None) and "intern" not in q.lower():
        q += " intern"
    if job_type in ("full-time", "part-time"):
        q = q.replace(" intern", "")
    return q


def _fetch_all(S: dict) -> None:
    pr = S["v2"]["prefs"]
    countries = pr.get("countries") or ["Malaysia"]
    for role in pr["roles"]:
        q = _query(role, pr.get("job_type", "internship"))
        sources = [(f"Google Jobs · {c}", lambda c=c: jobsdb.fetch_jsearch(f"{q} {c}", pages=1,
                                                                          country=jobsdb.COUNTRY_CODE.get(c.lower(), "my")))
                   for c in countries[:3]]
        sources += [(f"Adzuna · {c}", lambda c=c: jobsdb.fetch_adzuna(q, jobsdb.COUNTRY_CODE[c.lower()]))
                    for c in countries[:3] if jobsdb.COUNTRY_CODE.get(c.lower()) in {"sg", "gb", "us", "au", "in", "ca", "de", "nl", "nz", "fr", "es", "za"}]
        if pr.get("remote_ok", True) or pr.get("anywhere"):
            sources.append(("Remotive (remote, worldwide)", lambda: jobsdb.fetch_remotive(q.replace(" intern", ""))))
        if pr.get("anywhere") or {"germany", "netherlands", "france", "spain", "ireland"} & {c.lower() for c in countries}:
            sources.append(("Arbeitnow (Europe)", lambda: jobsdb.fetch_arbeitnow(q)))
        for label, fn in sources:
            e = step(S, "search", f"Searching {label} for “{role}”")
            con = jobsdb.db()
            con.execute("create table if not exists refreshed(query text primary key, at real, n int)")
            key = f"v2|{label}|{q}"
            row = con.execute("select at, n from refreshed where query=?", (key,)).fetchone()
            if row and time.time() - row["at"] < jobsdb.LIVE_TTL:
                e.update(state="done", summary=f"Up to date ({row['n']} listings, checked {round((time.time() - row['at']) / 60)} min ago)")
                continue
            try:
                rows = fn()
                jobsdb.save(rows)
                con.execute("insert or replace into refreshed values(?,?,?)", (key, time.time(), len(rows)))
                con.commit()
                e.update(state="done", summary=f"{len(rows)} live listings")
            except Exception as ex:  # quota/network: stored listings still work
                e.update(state="error", summary=f"Unavailable ({type(ex).__name__}); using saved listings")


def _in_scope(S: dict, jobs: list[dict]) -> list[dict]:
    """Country, radius and remote filters for any place on earth."""
    pr = S["v2"]["prefs"]
    loc = pr.get("location") or {}
    origin = (loc["lat"], loc["lon"]) if loc.get("lat") else None
    countries = {c.lower() for c in pr.get("countries") or []}
    radius = float(pr.get("radius_km") or 50)
    out, looked = [], 0
    for j in jobs:
        remote = bool(j.get("remote"))
        if remote and not (pr.get("remote_ok", True) or pr.get("anywhere")):
            continue
        c = (j.get("country") or "").lower()
        if not remote and not pr.get("anywhere") and countries and c and c not in countries:
            continue
        here = (j["lat"], j["lon"]) if j.get("lat") and j.get("lon") else locate(j.get("location", ""))
        if not here and origin and not remote and looked < 12 and j.get("location"):
            looked += 1  # Nominatim allows ~1 request/s; cached after the first time
            g = jobsdb.geocode(j["location"])
            here = (g["lat"], g["lon"]) if g else None
        d = round(km(origin, here), 1) if origin and here else None
        if not remote and not pr.get("anywhere") and d is not None and d > radius:
            continue
        out.append({**j, "distance_km": d})
    return out


def run_search(S: dict) -> None:
    v, pr = S["v2"], S["v2"]["prefs"]
    v["stage"] = "search"
    _fetch_all(S)
    e = step(S, "match", "Matching and scoring every listing")
    pool = _in_scope(S, [j for j in jobsdb.all_jobs() if j["skills"]])
    hits = {j["id"]: j for role in pr["roles"] for j in matches(pool, role)}
    pool = list(hits.values()) if len(hits) >= 5 else pool
    cards = sorted((card(S, j) for j in pool), key=lambda c: (not c["stops"], c["chance"], c["fit"]), reverse=True)
    v["jobs"] = cards[:40]
    e.update(state="done", summary=f"{len(pool)} listings in scope, showing the best {len(v['jobs'])}")
    S["fresh_v2"] = {"at": time.time(), "count": len(pool)}
    v["stage"] = "jobs"


@router.post("/api/v2/search")
def search(b: Search, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    for k in b.remove:
        S["profile"]["skills"].pop(k, None)
    if not S["profile"]["skills"]:
        raise HTTPException(400, "Keep at least one skill")
    S["profile"]["confirmed"] = True  # the user's own click on "Looks right, search"
    S["live"] = []
    busy(S, True)
    S["v2"]["stage"] = "search"  # set before the thread starts so the first response already shows the search
    background(S, run_search)
    return state(S)


# ---------------------------------------------------------------- select + analysis + plan
class Select(BaseModel):
    id: str
    job_ids: list[str]


def analyse(S: dict, ids: list[str]) -> dict:
    v = S["v2"]
    have = S["profile"]["skills"]
    decisions, need, asked = {}, {}, {}
    for jid in ids:
        j = jobsdb.get(jid)
        c = next((x for x in v["jobs"] if x["id"] == jid), {})
        if not j:
            continue
        j = {**j, "distance_km": c.get("distance_km"), "country": c.get("country") or j.get("country", "")}
        d = decide(user_view(S, j), j)
        decisions[jid] = d
        for s, w in requirements(j)["importance"].items():
            need[s] = max(need.get(s, 0), w)
            asked[s] = asked.get(s, 0) + 1
    months = user_view(S)["months_experience"]
    proven = lambda s: s in have and evidence_level(have[s])[0] >= 0.55  # noqa: E731
    # Need: top importance (critical 1, high .67, preferred .33) scaled by how many selected jobs ask for it.
    # You: evidence strength (listed .35-.42, used .55-.6, GitHub .72, checkpoint .82) + a small experience bump.
    n = max(1, len(decisions))
    radar = sorted(({"skill": nice(s), "key": s, "you": skill_level(have.get(s), months),
                     "need": round(w / 3 * (0.7 + 0.3 * asked[s] / n), 2), "tier": w,
                     "basis": evidence_level(have[s])[1] if s in have else "Not shown yet"} for s, w in need.items()),
                   key=lambda x: (-x["need"], x["you"]))[:12]
    nows = [d["now"]["chance"] for d in decisions.values()] or [0]
    preps = [d["prepared"]["chance"] for d in decisions.values()] or [0]
    gaps = sorted({g["skill"] for d in decisions.values() for g in d["gaps"]})
    cv = S["profile"].get("cv") or {}
    v["analysis"] = {
        "radar": radar, "decisions": decisions,
        "summary": {"jobs": len(decisions), "avg_now": round(sum(nows) / len(nows), 1), "avg_prepared": round(sum(preps) / len(preps), 1),
                    "gaps": len(gaps), "prep_days": min(28, 2 + 2 * len(gaps))},
        "gap_skills": [nice(s) for s in gaps],
        "experience": {"months": user_view(S)["months_experience"], "entries": len(cv.get("experience", []))},
        "strengths": [f"{nice(s)} ({have[s][:60]})" for s, w in sorted(need.items(), key=lambda x: -x[1]) if proven(s)][:5]}
    return v["analysis"]


@router.post("/api/v2/select")
def select(b: Select, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    v = S["v2"]
    known = {j["id"] for j in v["jobs"]}
    ids = [i for i in b.job_ids if i in known][:15]
    if not ids:
        raise HTTPException(400, "Pick at least one job")
    v["selected"] = ids
    with _lock:
        analyse(S, ids)
    v["stage"] = "analysis"
    return state(S)


class Plan(BaseModel):
    id: str
    choices: dict[str, str]


def project_for(gaps: set[str], wanted: set[str] = frozenset()) -> dict | None:
    """The portfolio project template that covers the most gap skills; with no gaps, the best showcase of the skills the
    jobs want. None only when no template touches either."""
    score = lambda p: (len(gaps & set(p["skills"])), len(wanted & set(p["skills"])))  # noqa: E731
    best = max(PROJECTS, key=score, default=None)
    return best if best and any(score(best)) else None


@router.post("/api/v2/plan")
def plan(b: Plan, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    v = S["v2"]
    v["plan"] = {k: ("prepare" if c == "prepare" else "apply") for k, c in b.choices.items() if k in v["selected"]}
    prep = [k for k, c in v["plan"].items() if c == "prepare"]
    gaps = {s for k in prep for g in (v["analysis"] or {}).get("decisions", {}).get(k, {}).get("gaps", []) for s in [g["skill"]]}
    # Always suggest a project: one that closes the gaps, else a stretch project that showcases what the jobs want.
    targets = prep or list(v["plan"])
    jobs = [j for j in (jobsdb.get(k) for k in targets) if j]
    wanted = {s for j in jobs for s in j.get("skills") or ()}
    t = project_for(gaps, wanted)
    if not t and wanted:  # no template fits these jobs: a showcase project built around their own top skills
        top = sorted(wanted)[:5]
        t = {"id": "showcase", "title": f"Showcase project for {jobs[0]['title'][:60]}: {', '.join(nice(s) for s in top[:3])}",
             "skills": top}
    if t and targets and t["id"] not in {p["template"] for p in v["projects"]}:
        v["projects"].append({"id": f"p{len(v['projects']) + 1}", "template": t["id"], "title": t["title"],
                              "skills": [nice(s) for s in t["skills"]], "gap_skills": [nice(s) for s in sorted(gaps & set(t["skills"]))],
                              "kind": "gap" if gaps & set(t["skills"]) else "showcase",
                              "brief": "", "steps": [], "status": "todo", "repo_url": "", "pages_url": "", "cv_line": "",
                              "for_jobs": targets})
    v["stage"] = "prepare" if prep else "cv"
    return state(S)


@router.get("/api/v2/state")
def get_state(id: str, x_passcode: str | None = Header(None)):
    return state(session(id, x_passcode))


class Stage(BaseModel):
    id: str
    stage: str


@router.post("/api/v2/stage")
def set_stage(b: Stage, x_passcode: str | None = Header(None)):
    """Journey rail: revisit any stage."""
    S = session(b.id, x_passcode)
    if b.stage in {"brief", "search", "jobs", "analysis", "prepare", "projects", "cv", "interview", "apply"}:
        S["v2"]["stage"] = b.stage
    return state(S)


# ---------------------------------------------------------------- small actions: reset cost, add a skill
class Id(BaseModel):
    id: str


@router.post("/api/v2/reset-cost")
def reset_cost(b: Id, x_passcode: str | None = Header(None)):
    """'Reset cost': this session's figure and per-session cap restart at zero. No rows are deleted and the overall cap still applies."""
    S = session(b.id, x_passcode)
    llm.reset_session(S["id"])
    return state(S)


@router.get("/api/v2/skills")
def known_skills(id: str, x_passcode: str | None = Header(None)):
    session(id, x_passcode)
    return {"skills": sorted((nice(k) for k in SKILLS), key=str.lower)}


class AddSkill(BaseModel):
    id: str
    skill: str


@router.post("/api/v2/skills")
def add_skill(b: AddSkill, x_passcode: str | None = Header(None)):
    """Add a skill on the skill-check screen. Only skills Pip can match to jobs are accepted."""
    S = session(b.id, x_passcode)
    name = re.sub(r"\s+", " ", b.skill).strip()
    if not 1 <= len(name) <= 60:
        raise HTTPException(400, "Type a skill name (up to 60 characters).")
    k = canon(name)
    if not k:
        raise HTTPException(400, f"Pip doesn't know “{name}” yet. Pick a skill from the list so it can be matched to jobs.")
    if k in S["profile"]["skills"]:
        raise HTTPException(400, f"{nice(k)} is already on your list.")
    with _lock:
        S["profile"]["skills"][k] = "Told Unlockd: you added it on the skill check"
    return state(S)
