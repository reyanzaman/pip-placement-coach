"""Chance of success for one application, computed in code (no AI) so every number can be explained.

Bands follow career-ops (1-5: Strong apply 4.5+, Apply 4.0+, Maybe 3.0+, Skip below 3.0); hard stops force Skip.
Unlike career-ops' holistic model score, this is a weighted sum, so the same inputs always give the same answer.
"""
import math
import re
import time

WEIGHTS = {"skills": 30, "evidence": 12, "experience": 15, "education": 6, "eligibility": 10,
           "materials": 10, "interview": 7, "competition": 6, "momentum": 4}
LABELS = {"skills": "Skill match", "evidence": "Proof of skills", "experience": "Experience level",
          "education": "Education", "eligibility": "Location & work rights", "materials": "CV & cover letter",
          "interview": "Interview readiness", "competition": "Competition & freshness", "momentum": "Search momentum"}

_YEARS = re.compile(r"(\d+)\s*\+?\s*(?:-\s*\d+\s*)?(?:years?|yrs?)(?:\s+of)?\s+(?:\w+\s+){0,3}experience", re.I)
_SENIOR = re.compile(r"\b(senior|lead|principal|staff|manager|head of)\b", re.I)
_JUNIOR = re.compile(r"\b(intern|internship|graduate|trainee|junior|entry[- ]level|fresh grad)\w*", re.I)
_DEGREE = re.compile(r"\b(bachelor|degree|diploma|master|phd|undergraduate|bsc|ba|beng)\b", re.I)
_NO_SPONSOR = re.compile(r"(no|not|unable to|cannot|can't)\s+(provide\s+|offer\s+)?(visa\s+)?sponsor|"
                         r"must (have|hold) (the )?(right|authori[sz]ation|eligibility) to work|"
                         r"(citizens?|permanent residents?|PR) only|only (malaysian|singaporean|us) citizens", re.I)
_SPONSOR = re.compile(r"visa sponsorship (is )?(available|provided|offered)|will sponsor|sponsorship available", re.I)
_CRITICAL = re.compile(r"(must|required|requirement|essential|mandatory|minimum|you have|proficien)", re.I)
_PREFERRED = re.compile(r"(nice to have|preferred|bonus|plus|advantage|desirable|good to have)", re.I)


def requirements(job: dict) -> dict:
    """Read what a listing asks for: importance per skill, years, level, degree, work-right rules."""
    text = job.get("description") or ""
    imp = {}
    for line in re.split(r"[\n.;]", text):
        from .skills import scan  # local import keeps this module importable for the tests
        for s in scan(line):
            tier = 3 if _CRITICAL.search(line) else 1 if _PREFERRED.search(line) else 2
            imp[s] = max(imp.get(s, 0), tier)
    for s in job.get("skills", set()):
        imp.setdefault(s, 2)
    years = [int(m.group(1)) for m in _YEARS.finditer(text) if int(m.group(1)) < 20]
    title = job.get("title", "")
    return {"importance": imp, "years": min(years) if years else 0,
            "senior": bool(_SENIOR.search(title)), "junior": bool(_JUNIOR.search(title + " " + text[:300])),
            "degree": bool(_DEGREE.search(text)), "no_sponsor": bool(_NO_SPONSOR.search(text)),
            "sponsor": bool(_SPONSOR.search(text))}


def _age_days(posted: str) -> float | None:
    try:
        return (time.time() - time.mktime(time.strptime(posted[:10], "%Y-%m-%d"))) / 86400
    except (ValueError, TypeError):
        return None


def factors(user: dict, job: dict, req: dict | None = None) -> dict:
    """Each factor in 0..1. `user` keys: skills {skill: evidence}, months_experience, has_degree, work_rights [countries],
    country_of_job, distance_ok, ats (0-100), letter (bool), interview (0-100 or None), applied_this_week (int)."""
    req = req or requirements(job)
    have, imp = set(user["skills"]), req["importance"]
    total = sum(imp.values()) or 1
    f = {"skills": sum(w for s, w in imp.items() if s in have) / total}
    matched = [s for s in imp if s in have]
    proven = [s for s in matched if not str(user["skills"][s]).lower().startswith(("you listed", "told"))]
    f["evidence"] = len(proven) / len(matched) if matched else 0.0
    need = req["years"] * 12 if not req["junior"] else 0
    f["experience"] = 0.2 if req["senior"] else 1.0 if not need else min(1.0, user.get("months_experience", 0) / need)
    f["education"] = 1.0 if (not req["degree"] or user.get("has_degree", True)) else 0.4
    rights = {c.lower() for c in user.get("work_rights", [])}
    country = (user.get("country_of_job") or "").lower()
    allowed = not country or country in rights or "any" in rights
    f["eligibility"] = (1.0 if allowed else 0.6 if req["sponsor"] else 0.3) * (1.0 if user.get("distance_ok", True) else 0.5)
    f["materials"] = 0.7 * user.get("ats", 60) / 100 + 0.3 * bool(user.get("letter"))
    f["interview"] = (user.get("interview") or 0) / 100
    age = _age_days(job.get("posted", ""))
    f["competition"] = (0.5 if age is None else max(0.1, 1 - age / 45)) * (0.8 if job.get("remote") else 1.0)
    n = user.get("applied_this_week", 0)
    f["momentum"] = 1.0 if n <= 10 else max(0.4, 1 - (n - 10) / 30)  # signal over volume
    stops = []
    if job.get("flags"):
        stops.append("Possible scam: " + "; ".join(job["flags"])[:120])
    if not allowed and req["no_sponsor"]:
        stops.append(f"Needs the right to work in {user.get('country_of_job')} and offers no sponsorship")
    if req["senior"]:
        stops.append("Senior role: far above internship level")
    return {"f": f, "stops": stops, "req": req}


def chance(user: dict, job: dict, req: dict | None = None) -> dict:
    """Weighted fit (0-100) -> estimated interview-callback chance and a career-ops band."""
    r = factors(user, job, req)
    fit = sum(WEIGHTS[k] * v for k, v in r["f"].items())
    # logistic calibrated so a cold, weak application ~3% and a strong, prepared one ~30% get a callback
    p = 0.34 / (1 + math.exp(-(fit - 74) / 9))
    if r["stops"]:
        p = min(p, 0.01)
    grade = 1 + 4 * fit / 100
    band = "Skip" if r["stops"] or grade < 3 else "Maybe" if grade < 4 else "Apply" if grade < 4.5 else "Strong apply"
    pct = round(100 * p, 1)
    return {"fit": round(fit, 1), "grade": round(grade, 1), "band": band, "chance": pct,
            "range": [round(pct * .75, 1), round(min(60, pct * 1.25), 1)], "stops": r["stops"],
            "factors": [{"key": k, "label": LABELS[k], "score": round(v, 2), "weight": WEIGHTS[k],
                         "points": round(WEIGHTS[k] * v, 1)} for k, v in r["f"].items()]}


def prepared(user: dict, job: dict, req: dict | None = None) -> dict:
    """The same job after Pip's preparation: gap skills learned and proven by a published project,
    a tailored CV (ATS 90+), a checked cover letter and a practised interview."""
    req = req or requirements(job)
    skills = dict(user["skills"])
    for s in req["importance"]:
        skills.setdefault(s, "Pip course + published project")
    after = {**user, "skills": skills, "ats": max(user.get("ats", 60), 92), "letter": True,
             "interview": max(user.get("interview") or 0, 75)}
    return chance(after, job, req)


def decide(user: dict, job: dict) -> dict:
    """Both numbers, the gain, and the factors that move the most."""
    req = requirements(job)
    now, prep = chance(user, job, req), prepared(user, job, req)
    gains = sorted(({"label": a["label"], "gain": round(b["points"] - a["points"], 1)}
                    for a, b in zip(now["factors"], prep["factors"])), key=lambda x: -x["gain"])
    gaps = sorted((s for s in req["importance"] if s not in user["skills"]), key=lambda s: -req["importance"][s])
    return {"now": now, "prepared": prep, "gain": round(prep["chance"] - now["chance"], 1),
            "drivers": [g for g in gains if g["gain"] > 0][:3],
            "gaps": [{"skill": s, "importance": {3: "critical", 2: "high", 1: "preferred"}[req["importance"][s]]} for s in gaps],
            "prep_days": min(21, 2 + 3 * len(gaps))}
