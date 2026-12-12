"""Matching and the Unlock engine. Pure Python, no AI: every number here is reproducible."""
import re

from .skills import PROJECTS, km, locate

QUALIFIED = 0.7  # share of a job's skills the student must have to count as "qualified now"


def fit(have: set[str], need: set[str]) -> float:
    return len(have & need) / len(need) if need else 0.0


def qualified(have: set[str], need: set[str]) -> bool:
    return bool(need) and fit(have, need) >= QUALIFIED


def nearby(jobs: list[dict], home: str, radius_km: float, remote_ok: bool = True) -> list[dict]:
    """Jobs inside the commute radius. Each job gets a `distance_km` (None when the location is unknown)."""
    origin = locate(home)
    out = []
    for j in jobs:
        here = (j["lat"], j["lon"]) if j.get("lat") and j.get("lon") else locate(j.get("location", ""))
        d = round(km(origin, here), 1) if origin and here else None
        if j.get("remote") and remote_ok:
            out.append({**j, "distance_km": d, "remote": True})
        elif d is None or d <= radius_km:  # unknown location: keep it, the card says "distance unknown"
            out.append({**j, "distance_km": d})
    return out


ROLE_WORDS = {  # the brief's role chips -> words that show up in matching job titles
    "software": ["software", "developer", "engineer", "engineering", "backend", "back-end", "web", "programmer", "full stack", "fullstack", "it"],
    "backend": ["backend", "back-end", "software", "developer", "engineer", "web"],
    "data": ["data", "analyst", "analytics", "business intelligence", "bi"],
    "ai": ["ai", "machine learning", "ml", "data scientist", "data science", "deep learning", "artificial intelligence"],
    "machine learning": ["machine learning", "ai", "ml", "data scientist", "data science"],
    "product": ["product"],
    "ux": ["ux", "ui", "design", "designer", "user experience"],
    "design": ["design", "designer", "ux", "ui", "graphic"],
    "marketing": ["marketing", "social media", "content", "digital", "brand", "seo", "communications"],
    "finance": ["finance", "financial", "accounting", "accountant", "audit", "tax", "accounts"],
    "accounting": ["accounting", "accountant", "audit", "tax", "finance", "accounts"],
    "cyber": ["cyber", "cybersecurity", "security", "soc", "infosec"],
    "security": ["security", "cyber", "cybersecurity"],
    "business": ["business", "analyst", "operations", "strategy"],
    "mobile": ["mobile", "android", "ios", "flutter", "app developer"],
}
STOP = {"intern", "internship", "and", "the", "for", "role", "a", "an", "or"}


def matches(jobs: list[dict], role: str) -> list[dict]:
    """Jobs whose title fits the role (whole-word match), with no fallback."""
    r = role.lower().replace("/", " ")
    words = {w for k, ws in ROLE_WORDS.items() if re.search(rf"\b{re.escape(k)}\b", r) for w in ws}
    words |= {w for w in re.findall(r"[a-z][a-z+#.-]+", r) if len(w) > 2 and w not in STOP}
    pat = re.compile(r"\b(" + "|".join(map(re.escape, sorted(words, key=len, reverse=True))) + r")\b", re.I) if words else None
    return [j for j in jobs if pat and pat.search(j["title"])]


def relevant(jobs: list[dict], role: str, minimum: int = 8) -> list[dict]:
    """Jobs whose title fits the target role. Falls back to the whole pool if too few match."""
    hits = matches(jobs, role)
    return hits if len(hits) >= minimum else jobs


ROLE_CHOICES = ["Software / Backend", "Data analyst", "AI / Machine learning", "Product", "UX / UI design",
                "Marketing", "Finance / Accounting"]  # the brief form's chips


def best_role(have: set[str], jobs: list[dict]) -> dict:
    """For a student who left the role blank: the internship type where they already qualify for the most nearby
    roles (ties: the better average fit). Plain counting, so Pip can explain its choice exactly."""
    best = None
    for role in ROLE_CHOICES:
        pool = [j for j in matches(jobs, role) if j["skills"]]
        if not pool:
            continue
        fits = sorted((fit(have, j["skills"]) for j in pool), reverse=True)
        key = (sum(qualified(have, j["skills"]) for j in pool), sum(fits[:5]) / min(len(fits), 5))
        if best is None or key > best["_key"]:
            best = {"role": role, "qualified": key[0], "listings": len(pool), "_key": key}
    if not best:
        return {"role": "", "qualified": 0, "listings": 0}
    best.pop("_key")
    return best


def rank(have: set[str], jobs: list[dict], role: str = "") -> list[dict]:
    """Jobs with known skills, best fit first. Title words matching the target role break ties."""
    words = {w for w in role.lower().split() if len(w) > 2}
    out = []
    for j in jobs:
        need = j["skills"]
        if not need:
            continue
        title_hit = sum(w in j["title"].lower() for w in words)
        out.append({**j, "fit": round(fit(have, need), 2), "have": sorted(have & need), "missing": sorted(need - have),
                    "qualified": qualified(have, need), "_key": (fit(have, need), title_hit)})
    return sorted(out, key=lambda x: x["_key"], reverse=True)


def unlocks(have: set[str], new: set[str], jobs: list[dict]) -> list[dict]:
    """Jobs the student doesn't qualify for yet but would with `new` skills added."""
    return [j for j in jobs if j["skills"] and not qualified(have, j["skills"]) and qualified(have | new, j["skills"])]


def unlock(have: set[str], jobs: list[dict], picks: int = 3) -> dict:
    """Greedy set cover: choose the projects that turn the most not-yet-qualified jobs into qualified ones.

    Returns the before/after job counts and, per chosen project, the jobs it unlocks and the new skills it adds.
    """
    scored = [j for j in jobs if j["skills"]]
    before = sum(qualified(have, j["skills"]) for j in scored)
    skills, plan = set(have), []
    for _ in range(picks):
        best = None
        for p in PROJECTS:
            if any(x["id"] == p["id"] for x in plan):
                continue
            new = set(p["skills"]) - skills
            if not new:
                continue
            gained = unlocks(skills, new, scored)
            if gained and (best is None or len(gained) > len(best[1])):
                best = (p, gained, new)
        if not best:
            break
        p, gained, new = best
        skills |= new
        plan.append({**p, "new_skills": sorted(new), "unlocks": len(gained),
                     "examples": [{"id": j["id"], "title": j["title"], "company": j["company"]} for j in gained[:5]]})
    after = sum(qualified(skills, j["skills"]) for j in scored)
    return {"total_jobs": len(scored), "qualified_now": before, "qualified_after": after, "projects": plan}
