"""Run: .venv\\Scripts\\python -m tests.test_core   (plain asserts, no framework)"""
from unlockd.engine import nearby, rank, unlock
from unlockd.skills import scam_flags, scan, scan_with_evidence

# --- skill extraction: aliases, word boundaries, no false hits
assert scan("Built a REST API in Python with FastAPI and Postgres, deployed via Docker") == \
    {"rest api", "python", "fastapi", "postgresql", "docker"}
assert scan("Java and JavaScript") == {"java", "javascript"}
assert "java" not in scan("JavaScript only")
assert "sql" not in scan("MySQL") and "mysql" in scan("MySQL")
assert "c++" in scan("C++ and C#") and "c#" in scan("C++ and C#")
assert scan("Sem 2, excellent grades, reactive") == set()          # no "sem", "excel", "react" false hits
assert scan_with_evidence("Skills\nPython, SQL\nProject: Flask app")["flask"] == "Project: Flask app"

# --- scam rules
assert scam_flags("Earn RM500 per day! Contact via WhatsApp. Small registration fee.")
assert not scam_flags("Software engineering intern, Python, apply through our careers page")

# --- radius filter: XMUM (Sepang) -> Cyberjaya is ~13 km, Penang is ~300 km
jobs = [
    {"id": "a", "title": "Backend Intern", "company": "A", "location": "Cyberjaya, Selangor", "skills": {"python", "sql", "docker"}},
    {"id": "b", "title": "Backend Intern", "company": "B", "location": "Penang", "skills": {"python", "sql"}},
    {"id": "c", "title": "Remote Intern", "company": "C", "location": "Penang", "remote": True, "skills": {"python"}},
]
near = {j["id"] for j in nearby(jobs, "XMUM Sepang", 30)}
assert near == {"a", "c"}, near
from unlockd.engine import relevant
pool = [{"title": t} for t in ["Software Engineer Intern", "Web Developer Intern", "Audit Intern", "Marketing Intern"]]
assert [j["title"] for j in relevant(pool, "Software / Backend", minimum=1)] == ["Software Engineer Intern", "Web Developer Intern"]
assert [j["title"] for j in relevant(pool, "Finance / Accounting", minimum=1)] == ["Audit Intern"]
assert len(relevant(pool, "Astronaut", minimum=1)) == 4          # nothing fits: fall back to the whole pool
from unlockd.skills import PLACES, locate
assert locate("XMUM, Sepang") == PLACES["xmum"]                      # first place named wins
assert locate("Jakarta, Indonesia; Kuala Lumpur, Malaysia") == PLACES["kuala lumpur"]

# --- ranking + unlock engine on a hand-built market
have = {"python", "sql"}
market = [
    {"id": "1", "title": "Data Intern", "company": "X", "skills": {"python", "sql"}},                       # qualified now
    {"id": "2", "title": "Backend Intern", "company": "Y", "skills": {"python", "fastapi", "docker"}},       # needs rest-api project
    {"id": "3", "title": "API Intern", "company": "Z", "skills": {"python", "postgresql", "rest api"}},      # needs rest-api project
    {"id": "4", "title": "ML Intern", "company": "W", "skills": {"python", "machine learning", "pandas"}},   # needs ml project
    {"id": "5", "title": "Unknown", "company": "V", "skills": set()},                                       # no skills -> ignored
]
r = rank(have, market, "data intern")
assert r[0]["id"] == "1" and r[0]["qualified"] and len(r) == 4
u = unlock(have, market)
assert u["qualified_now"] == 1 and u["total_jobs"] == 4
assert u["projects"][0]["id"] == "rest-api" and u["projects"][0]["unlocks"] == 2, u["projects"][0]
assert u["qualified_after"] == 4, u

# --- no-invention guard: a bullet claiming Kubernetes is dropped when the profile has no Kubernetes evidence
from unlockd.cv import guard, read_text, render, xray
t = {"summary": "Backend-focused CS student.",
     "experience": [{"title": "Intern", "org": "Demo Sdn Bhd", "dates": "2026",
                     "bullets": ["Built REST APIs in Python and FastAPI", "Deployed services on Kubernetes"]}],
     "projects": [{"name": "Campus Bus Tracker", "bullets": ["Flask app with PostgreSQL used by 200 students"]}],
     "skills_order": ["FastAPI", "Python"]}
removed = guard(t, {"python", "fastapi", "rest api", "flask", "postgresql"})
assert len(removed) == 1 and "kubernetes" in removed[0], removed
assert t["experience"][0]["bullets"] == ["Built REST APIs in Python and FastAPI"]
assert t["skills"][:2] == ["FastAPI", "Python"], t["skills"]

# --- render an ATS CV, then X-ray it: clean text, all sections found, keywords counted
import tempfile
from pathlib import Path
import pymupdf
tmp = Path(tempfile.mkdtemp())
profile = {"cv": {"name": "Aina Test (synthetic)", "email": "aina@example.com", "phone": "+60 12-345 6789",
                  "location": "Sepang", "links": [], "education": [{"school": "XMUM", "degree": "BSc Software Engineering",
                  "dates": "2024-2028", "details": "CGPA 3.6"}], "certifications": [], "languages": ["English", "Mandarin"],
                  "other_skills": []}}
files = render(profile, t, tmp / "cv")
x = xray(tmp / files["pdf"], {"python", "fastapi", "docker"})
assert x["ats_score"] >= 90 and not x["issues"], x
assert x["keywords"]["matched"] == ["fastapi", "python"] and x["keywords"]["missing"] == ["docker"], x["keywords"]
assert (tmp / files["docx"]).exists() and "Demo Sdn Bhd" in read_text(tmp / files["docx"])[0]

# --- OCR: the same CV as a photo gives (nearly) the same skills
with pymupdf.open(tmp / files["pdf"]) as d:
    d[0].get_pixmap(dpi=150).save(tmp / "photo.png")
ocr_text, method = read_text(tmp / "photo.png")
pdf_skills = scan(read_text(tmp / files["pdf"])[0])
assert method.startswith("OCR") and len(scan(ocr_text) & pdf_skills) >= 0.9 * len(pdf_skills), (scan(ocr_text), pdf_skills)
assert xray(tmp / "photo.png")["ats_score"] < 10   # an image CV is invisible to an ATS

# --- best_role: with the role left blank, Pip picks the type where the student already qualifies most
from unlockd.engine import best_role
pool = [{"title": "Data Analyst Intern", "skills": {"sql", "excel"}}, {"title": "Business Intelligence Intern", "skills": {"sql", "power bi"}},
        {"title": "Backend Developer Intern", "skills": {"java", "spring", "docker"}}, {"title": "Marketing Intern", "skills": {"seo"}}]
pick = best_role({"sql", "excel", "python"}, pool)
assert pick["role"] == "Data analyst" and pick["qualified"] == 1 and pick["listings"] == 2, pick
assert best_role({"seo"}, pool)["role"] == "Marketing"
assert best_role(set(), [])["role"] == ""

# --- model text shown on screen: a stray escape like · becomes the real character
from unlockd.agent import _s
assert _s("Cheat sheet " + chr(92) + "u00b7 RGA") == "Cheat sheet · RGA" and _s("plain") == "plain"

# --- a failed AI call mid-turn rolls the history back, so the student's next message still works
from types import SimpleNamespace
from unlockd import agent as ag
calls = []
def fake_chat(messages, session, tools=None, as_json=False):
    calls.append(1)
    if len(calls) == 1:  # first: the model asks for a tool
        tc = SimpleNamespace(id="t1", function=SimpleNamespace(name="checklist_status", arguments="{}"))
        return SimpleNamespace(tool_calls=[tc], content=None, model_dump=lambda **k: {"role": "assistant", "tool_calls": [{"id": "t1"}]})
    raise RuntimeError("503 overloaded")  # then the service fails
real_chat, ag.llm.chat = ag.llm.chat, fake_chat
S = ag.new_session()
n = len(S["messages"])
try:
    ag.turn(S, "hello")
    raise AssertionError("turn should re-raise")
except RuntimeError:
    pass
finally:
    ag.llm.chat = real_chat
assert len(S["messages"]) == n, S["messages"][n:]
assert all(e["state"] != "running" for e in S["live"])

# --- live refresh: fetches once, then serves from the store until the TTL passes
from unlockd import jobs as J
J.DB, real_fetch, n_calls = tmp / "live.db", J.fetch_jsearch, []
J.fetch_jsearch = lambda q, pages=1: n_calls.append(q) or [{"id": "js-1", "title": "Data Analyst Intern", "company": "Q", "location": "Cyberjaya",
                                                        "description": "SQL and Python", "url": "", "source": "test", "posted": "2099-01-01"}]
import os as _os
_os.environ.setdefault("JSEARCH_KEY", "test")
first, again = J.refresh("Data analyst"), J.refresh("Data analyst")
assert first["new"] == 1 and not first["cached"] and again["cached"] and len(n_calls) == 1, (first, again, n_calls)
assert n_calls[0] == "data analyst intern Malaysia" and [j["id"] for j in J.all_jobs()] == ["js-1"]
J.save([{**J.all_jobs()[0], "id": "js-old", "title": "Old Intern", "posted": "2001-01-01", "description": "x"}])
assert "js-old" not in {j["id"] for j in J.all_jobs()}  # stale listings are hidden
J.fetch_jsearch = real_fetch

print("all core checks passed")

# --- chance of success: monotone in skills, preparing helps, hard stops force Skip
from unlockd.chance import chance, decide
job = {"title": "Data Analyst Intern", "skills": {"python", "sql", "power bi"}, "posted": "",
       "description": "Requirements: must know Python and SQL. Power BI is a plus."}
weak = {"skills": {"python": "you listed it"}, "ats": 50}
strong = {"skills": {"python": "Project: x", "sql": "Project: y", "power bi": "Job: z"}, "ats": 90, "letter": True, "interview": 80}
assert chance(weak, job)["chance"] < chance(strong, job)["chance"]
d = decide(weak, job)
assert d["prepared"]["chance"] > d["now"]["chance"] and d["gaps"][0]["skill"] == "sql", d["gaps"]
visa = {**job, "description": job["description"] + " Applicants must have the right to work in Singapore. No visa sponsorship."}
r = chance({**strong, "work_rights": ["Malaysia"], "country_of_job": "Singapore"}, visa)
assert r["band"] == "Skip" and r["stops"], r
print("chance checks passed")

# --- competitive interview: speech delivery is measured in code
from unlockd.arena import delivery
d = delivery("um so basically I built a dashboard and um it helped the team " * 3, 12, True)
assert d["fillers"] == 9 and d["pace"] == "too fast", d
assert "wpm" not in delivery("typed answer here", None, False)
print("arena checks passed")
