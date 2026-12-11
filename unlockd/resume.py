"""The v2 resume: JSON Resume (jsonresume.org) plus a design block (`meta`), one HTML template per design that feeds
both the live preview and the PDF (PyMuPDF Story), and a DOCX twin. All four designs are ATS-safe: one column,
standard headings, real text, no layout tables or images."""
import copy
import html
import json
import re
from pathlib import Path
from string import Template

import docx
import pymupdf
from docx.shared import Pt, RGBColor
from fastapi import APIRouter, Header, HTTPException
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel

from . import agent
from . import cv as cvmod
from . import jobs as jobsdb
from .skills import canon, nice
from .v2 import background, rescore, _lock, session, state, step

router = APIRouter()
TEMPLATES_DIR = Path(__file__).parent / "templates"
TEMPLATES = ("classic", "modern", "compact", "elegant")
FONTS = {  # preview stack (browser), PDF family (PyMuPDF built-in fonts)
    "Inter": ("Inter, Arial, Helvetica, sans-serif", "sans-serif"),
    "Roboto": ("Roboto, Arial, Helvetica, sans-serif", "sans-serif"),
    "Georgia": ("Georgia, 'Times New Roman', serif", "serif"),
    "Source Serif": ("'Source Serif 4', 'Source Serif Pro', Georgia, serif", "serif"),
}
SECTIONS = ("summary", "work", "projects", "education", "skills", "certificates", "languages")
HEADINGS = {"summary": "Summary", "work": "Experience", "projects": "Projects", "education": "Education",
            "skills": "Skills", "certificates": "Certifications", "languages": "Languages"}
MARGINS = {"classic": (50, 45), "modern": (48, 42), "compact": (36, 30), "elegant": (56, 48)}  # PDF points (x, y)
DEFAULT_META = {"template": "classic", "accent": "#1d4ed8", "font": "Inter", "size": 10.5, "spacing": 1.0,
                "sections": list(SECTIONS), "job_id": ""}

# ---------------------------------------------------------------- schema + validation
S_, L_ = ("str", 300), ("str", 2000)
SHAPE = {
    "basics": {"name": S_, "label": S_, "email": S_, "phone": S_, "url": S_, "summary": L_,
               "location": {"city": S_, "region": S_, "countryCode": S_}, "profiles": [{"network": S_, "username": S_, "url": S_}]},
    "work": [{"name": S_, "position": S_, "url": S_, "location": S_, "startDate": S_, "endDate": S_, "summary": L_, "highlights": [S_]}],
    "education": [{"institution": S_, "studyType": S_, "area": S_, "startDate": S_, "endDate": S_, "score": S_, "courses": [S_]}],
    "projects": [{"name": S_, "description": L_, "url": S_, "startDate": S_, "endDate": S_, "highlights": [S_], "keywords": [S_]}],
    "skills": [{"name": S_, "level": S_, "keywords": [S_]}],
    "certificates": [{"name": S_, "issuer": S_, "date": S_, "url": S_}],
    "languages": [{"language": S_, "fluency": S_}],
}
MAX_ITEMS = 40


def _clean(v, shape, path: str):
    if isinstance(shape, tuple):
        if v is None:
            return ""
        if isinstance(v, bool) or not isinstance(v, (str, int, float)):
            raise ValueError(f"{path} must be text")
        v = str(v).strip()
        if len(v) > shape[1]:
            raise ValueError(f"{path} is too long (max {shape[1]} characters)")
        return v
    if isinstance(shape, list):
        if v is None:
            return []
        if not isinstance(v, list):
            raise ValueError(f"{path} must be a list")
        if len(v) > MAX_ITEMS:
            raise ValueError(f"{path} has too many entries (max {MAX_ITEMS})")
        return [_clean(x, shape[0], f"{path}[{i}]") for i, x in enumerate(v)]
    if v is None:
        v = {}
    if not isinstance(v, dict):
        raise ValueError(f"{path} must be an object")
    return {k: _clean(v.get(k), s, f"{path}.{k}") for k, s in shape.items()}  # unknown keys are dropped


def clean_meta(new: dict | None, old: dict | None) -> dict:
    m = {**DEFAULT_META, **(old or {})}
    new = new or {}
    if not isinstance(new, dict):
        raise ValueError("meta must be an object")
    if "template" in new:
        if new["template"] not in TEMPLATES:
            raise ValueError(f"meta.template must be one of {', '.join(TEMPLATES)}")
        m["template"] = new["template"]
    if "accent" in new:
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", str(new["accent"])):
            raise ValueError("meta.accent must be a colour like #1d4ed8")
        m["accent"] = new["accent"]
    if "font" in new:
        if new["font"] not in FONTS:
            raise ValueError(f"meta.font must be one of {', '.join(FONTS)}")
        m["font"] = new["font"]
    for k, lo, hi in (("size", 8, 14), ("spacing", 0.8, 1.6)):
        if k in new:
            try:
                x = float(new[k])
            except (TypeError, ValueError):
                raise ValueError(f"meta.{k} must be a number")
            if not lo <= x <= hi:
                raise ValueError(f"meta.{k} must be between {lo} and {hi}")
            m[k] = x
    if "sections" in new:
        secs = new["sections"]
        if not isinstance(secs, list) or any(s not in SECTIONS for s in secs):
            raise ValueError(f"meta.sections may only contain {', '.join(SECTIONS)}")
        m["sections"] = list(dict.fromkeys(secs))
    if "job_id" in new:
        m["job_id"] = str(new["job_id"] or "")[:120]
    return m  # ats, ats_issues, removed: set by the server only, kept from `old`


def validate(resume: dict, old_meta: dict | None = None) -> dict:
    """User edits -> a clean JSON Resume with meta. Raises ValueError with the field that is wrong."""
    if not isinstance(resume, dict):
        raise ValueError("resume must be an object")
    out = _clean(resume, SHAPE, "resume")
    out["meta"] = clean_meta(resume.get("meta"), old_meta)
    return out


# ---------------------------------------------------------------- build from the CV (facts only)
def _dates(s: str) -> tuple[str, str]:
    parts = re.split(r"\s+(?:-|–|—|to)\s+|\s*[–—]\s*", (s or "").strip(), maxsplit=1)
    return (parts[0].strip(), parts[1].strip()) if len(parts) == 2 else ((s or "").strip(), "")


def _network(url: str) -> str:
    host = re.sub(r"^https?://(www\.)?", "", url.lower()).split("/")[0]
    return {"github.com": "GitHub", "linkedin.com": "LinkedIn", "gitlab.com": "GitLab"}.get(host, "Website")


def from_cv(S: dict) -> dict:
    p, v = S["profile"], S["v2"]
    cv = p.get("cv") or {}
    pr = v.get("prefs") or {}
    links = [l for l in cv.get("links", []) if isinstance(l, str)] + [l for l in (pr.get("links") or {}).values() if l]
    links = [l if re.match(r"https?://", l) else "https://" + l for l in dict.fromkeys(links)]
    city = cv.get("location") or ""
    r = {
        "basics": {"name": cv.get("name", ""), "label": (pr.get("roles") or [""])[0], "email": cv.get("email", ""),
                   "phone": cv.get("phone", ""), "url": next((l for l in links if _network(l) == "Website"), ""), "summary": "",
                   "location": {"city": city}, "profiles": [{"network": _network(l), "url": l} for l in links if _network(l) != "Website"]},
        "work": [{"name": e.get("org", ""), "position": e.get("title", ""), "startDate": _dates(e.get("dates", ""))[0],
                  "endDate": _dates(e.get("dates", ""))[1], "highlights": e.get("bullets", [])} for e in cv.get("experience", [])],
        "education": [{"institution": e.get("school", ""), "studyType": e.get("degree", ""), "startDate": _dates(e.get("dates", ""))[0],
                       "endDate": _dates(e.get("dates", ""))[1], "courses": [e["details"]] if e.get("details") else []}
                      for e in cv.get("education", [])],
        "projects": [{"name": x.get("name", ""), "highlights": x.get("bullets", []), "keywords": x.get("tech", [])}
                     for x in cv.get("projects", [])],
        "skills": [{"name": "Skills", "keywords": [nice(s) for s in sorted(p["skills"])] + list(cv.get("other_skills", []))}],
        "certificates": [{"name": c} for c in cv.get("certifications", [])],
        "languages": [{"language": l} for l in cv.get("languages", [])],
    }
    for pj in v.get("projects", []):
        if pj.get("status") in ("published", "done") and pj.get("repo_url"):
            r["projects"].append({"name": pj["title"], "description": pj.get("cv_line", ""), "url": pj.get("pages_url") or pj["repo_url"],
                                  "keywords": pj["skills"]})
    _trim(r)
    return validate(r)


def _trim(r: dict) -> None:
    """Fit model/CV text into the schema limits instead of failing on one long line."""
    def walk(x, shape):
        if isinstance(shape, tuple):
            return str(x if x is not None else "")[:shape[1]]
        if isinstance(shape, list):
            return [walk(i, shape[0]) for i in (x or [])[:MAX_ITEMS]]
        return {k: walk((x or {}).get(k), s) for k, s in shape.items()}
    r.update(walk(r, SHAPE))


def get_resume(S: dict) -> dict:
    if not S["v2"].get("resume"):
        S["v2"]["resume"] = from_cv(S)
    return S["v2"]["resume"]


def add_project(S: dict, pj: dict) -> None:
    r = S["v2"].get("resume")
    if r and not any(x.get("url") in (pj.get("repo_url"), pj.get("pages_url")) for x in r["projects"]):
        r["projects"].append({"name": pj["title"], "description": pj.get("cv_line", ""), "url": pj.get("pages_url") or pj["repo_url"],
                              "startDate": "", "endDate": "", "highlights": [], "keywords": pj["skills"]})


# ---------------------------------------------------------------- HTML (shared by preview and PDF)
def _css(meta: dict, for_pdf: bool) -> str:
    size, sp = float(meta["size"]), float(meta["spacing"])
    font = FONTS.get(meta["font"], FONTS["Inter"])[1 if for_pdf else 0]
    t = Template((TEMPLATES_DIR / f"{meta['template']}.css").read_text(encoding="utf-8"))
    return t.substitute(font=font, size=f"{size:g}", lh=f"{1.3 * sp:.2f}", h1=f"{size * 1.9:.1f}", h2=f"{size * 1.15:.1f}",
                        gap=f"{8 * sp:.1f}", half=f"{4 * sp:.1f}", accent=meta["accent"])


def body_html(r: dict) -> str:
    e = html.escape
    b, m = r["basics"], r["meta"]
    joined = lambda *xs: ", ".join(x for x in xs if x)  # noqa: E731
    dates = lambda x: " – ".join(d for d in (x.get("startDate"), x.get("endDate")) if d)  # noqa: E731
    row = lambda main, d: f'<p class="row"><b>{e(main)}</b>{" · <span class=date>" + e(d) + "</span>" if d else ""}</p>'  # noqa: E731
    ul = lambda xs: "<ul>" + "".join(f"<li>{e(x)}</li>" for x in xs if x) + "</ul>" if any(xs) else ""  # noqa: E731
    contact = [b["email"], b["phone"], joined(b["location"].get("city"), b["location"].get("countryCode")), b["url"],
               *[p["url"] for p in b["profiles"]]]
    h = [f'<div class="head"><h1>{e(b["name"] or "Your Name")}</h1>',
         f'<p class="label">{e(b["label"])}</p>' if b["label"] else "",
         f'<p class="contact">{" | ".join(e(c) for c in contact if c)}</p></div>']
    for sec in m["sections"]:
        items = r.get(sec)
        if sec == "summary":
            if b["summary"]:
                h.append(f'<h2>Summary</h2><p>{e(b["summary"])}</p>')
            continue
        if not items:
            continue
        h.append(f"<h2>{HEADINGS[sec]}</h2>")
        for x in items:
            if sec == "work":
                h.append(f'<div class="item">{row(joined(x["position"], x["name"]), dates(x))}'
                         f'{"<p>" + e(x["summary"]) + "</p>" if x["summary"] else ""}{ul(x["highlights"])}</div>')
            elif sec == "projects":
                h.append(f'<div class="item">{row(x["name"], x["url"])}{"<p>" + e(x["description"]) + "</p>" if x["description"] else ""}'
                         f'{ul(x["highlights"])}{"<p>Tools: " + e(", ".join(x["keywords"])) + "</p>" if x["keywords"] else ""}</div>')
            elif sec == "education":
                h.append(f'<div class="item">{row(joined(joined(x["studyType"], x["area"]), x["institution"]), dates(x))}'
                         f'{"<p>" + e(x["score"]) + "</p>" if x["score"] else ""}{ul(x["courses"])}</div>')
            elif sec == "skills":
                name = "" if x["name"].lower() in ("skills", "") else f"<b>{e(x['name'])}:</b> "
                h.append(f'<p>{name}{e(", ".join(x["keywords"]))}</p>')
            elif sec == "certificates":
                h.append(f'<p>{e(joined(x["name"], x["issuer"], x["date"]))}</p>')
            elif sec == "languages":
                h.append(f'<p>{e(joined(x["language"], x["fluency"]))}</p>')
    return "".join(h)


def preview_html(r: dict) -> str:
    page = ("html{background:#e5e7eb}body{background:#fff;max-width:210mm;min-height:297mm;margin:16px auto;"
            f"padding:{MARGINS[r['meta']['template']][1]}pt {MARGINS[r['meta']['template']][0]}pt;box-sizing:border-box;"
            "box-shadow:0 2px 16px rgba(0,0,0,.12)}")
    return (f"<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{html.escape(r['basics']['name'] or 'Resume')}</title>"
            f"<style>{_css(r['meta'], False)}{page}</style></head><body>{body_html(r)}</body></html>")


def render(r: dict, out_base: Path) -> dict:
    """PDF (from the same HTML as the preview) and DOCX. Returns the file names."""
    m = r["meta"]
    pdf, dx = out_base.with_suffix(".pdf"), out_base.with_suffix(".docx")
    story = pymupdf.Story(html=body_html(r), user_css=_css(m, True))
    writer = pymupdf.DocumentWriter(str(pdf))
    mx, my = MARGINS[m["template"]]
    more, rect = True, pymupdf.paper_rect("a4")
    while more:
        dev = writer.begin_page(rect)
        more, _ = story.place(rect + (mx, my, -mx, -my))
        story.draw(dev)
        writer.end_page()
    writer.close()
    _docx(r, dx)
    return {"pdf": pdf.name, "docx": dx.name}


def _docx(r: dict, path: Path) -> None:
    m, b = r["meta"], r["basics"]
    d = docx.Document()
    st = d.styles["Normal"]
    st.font.name = {"Inter": "Calibri", "Roboto": "Arial"}.get(m["font"], "Georgia")
    st.font.size = Pt(float(m["size"]))
    accent = RGBColor.from_string(m["accent"][1:].upper())

    def head(text, level):
        hd = d.add_heading(text, level)
        for run in hd.runs:
            run.font.color.rgb = accent
    joined = lambda *xs: ", ".join(x for x in xs if x)  # noqa: E731
    dates = lambda x: " – ".join(v for v in (x.get("startDate"), x.get("endDate")) if v)  # noqa: E731
    head(b["name"] or "Your Name", 0)
    if b["label"]:
        d.add_paragraph(b["label"])
    d.add_paragraph(" | ".join(c for c in [b["email"], b["phone"], b["location"].get("city"), b["url"],
                                           *[p["url"] for p in b["profiles"]]] if c))

    def item(title, when, lines):
        p = d.add_paragraph()
        p.add_run(title).bold = True
        if when:
            p.add_run(f" · {when}")
        for ln in lines:
            if ln:
                d.add_paragraph(ln, style="List Bullet")
    for sec in m["sections"]:
        if sec == "summary":
            if b["summary"]:
                head("Summary", 1)
                d.add_paragraph(b["summary"])
            continue
        if not r.get(sec):
            continue
        head(HEADINGS[sec], 1)
        for x in r[sec]:
            if sec == "work":
                item(joined(x["position"], x["name"]), dates(x), ([x["summary"]] if x["summary"] else []) + x["highlights"])
            elif sec == "projects":
                item(x["name"], x["url"], [x["description"], *x["highlights"], "Tools: " + ", ".join(x["keywords"]) if x["keywords"] else ""])
            elif sec == "education":
                item(joined(joined(x["studyType"], x["area"]), x["institution"]), dates(x), [x["score"], *x["courses"]])
            elif sec == "skills":
                d.add_paragraph(("" if x["name"].lower() in ("skills", "") else x["name"] + ": ") + ", ".join(x["keywords"]))
            elif sec == "certificates":
                d.add_paragraph(joined(x["name"], x["issuer"], x["date"]))
            elif sec == "languages":
                d.add_paragraph(joined(x["language"], x["fluency"]))
    d.save(path)


# ---------------------------------------------------------------- tailoring (no-invention guard from cv.py)
def to_cv(r: dict) -> dict:
    """The resume in cv.py's shape, so tailor() works on the user's edited version."""
    b = r["basics"]
    dates = lambda x: " - ".join(v for v in (x.get("startDate"), x.get("endDate")) if v)  # noqa: E731
    return {"name": b["name"], "email": b["email"], "phone": b["phone"], "location": b["location"].get("city", ""),
            "summary": b["summary"],
            "experience": [{"title": w["position"], "org": w["name"], "dates": dates(w), "bullets": w["highlights"]} for w in r["work"]],
            "projects": [{"name": p["name"], "bullets": ([p["description"]] if p["description"] else []) + p["highlights"],
                          "tech": p["keywords"]} for p in r["projects"]],
            "education": [{"school": e["institution"], "degree": e["studyType"], "dates": dates(e), "details": ", ".join(e["courses"])}
                          for e in r["education"]],
            "skills": [k for s in r["skills"] for k in s["keywords"]]}


def merge_tailored(r: dict, t: dict, removed: list[str], job_id: str) -> dict:
    new = copy.deepcopy(r)
    if t.get("summary"):
        new["basics"]["summary"] = t["summary"]
    if t.get("experience"):
        old = {(w["position"].lower(), w["name"].lower()): w for w in r["work"]}
        new["work"] = []
        for x in t["experience"]:
            o = old.get((str(x.get("title", "")).lower(), str(x.get("org", "")).lower())) or {}
            s, e = _dates(x.get("dates", "")) if x.get("dates") else (o.get("startDate", ""), o.get("endDate", ""))
            new["work"].append({"name": x.get("org", ""), "position": x.get("title", ""), "startDate": s, "endDate": e,
                                "highlights": x.get("bullets", []), "summary": "", "url": o.get("url", ""), "location": o.get("location", "")})
    if t.get("projects"):
        old = {p["name"].lower(): p for p in r["projects"]}
        seen, out = set(), []
        for x in t["projects"]:
            o = old.get(str(x.get("name", "")).lower(), {})
            seen.add(str(x.get("name", "")).lower())
            out.append({**o, "name": x.get("name", ""), "description": "" if o.get("description") in x.get("bullets", []) else o.get("description", ""),
                        "highlights": x.get("bullets", [])})
        new["projects"] = out + [p for p in r["projects"] if p["url"] and p["name"].lower() not in seen]  # keep published links
    other = [k for s in r["skills"] for k in s["keywords"] if not canon(k)]
    new["skills"] = [{"name": "Skills", "level": "", "keywords": list(dict.fromkeys(list(t.get("skills", [])) + other))}]
    _trim(new)
    out = validate(new, r["meta"])
    out["meta"].update(job_id=job_id, removed=removed[:20])
    return out


def run_tailor(S: dict, job_id: str) -> None:
    e = step(S, "build_cv", "Tailoring your resume")
    job = jobsdb.get(job_id)
    r = get_resume(S)
    t, removed = cvmod.tailor({"cv": to_cv(r), "skills": S["profile"]["skills"]}, job, S["id"])
    S["v2"]["resume"] = merge_tailored(r, t, removed, job_id)
    e.update(state="done", summary=f"Tailored for {job['company']}" + (f"; removed {len(removed)} unproven line(s)" if removed else ""))


# ---------------------------------------------------------------- routes
class ResumeIn(BaseModel):
    id: str
    resume: dict


class Ref(BaseModel):
    id: str
    job_id: str = ""


@router.get("/api/v2/resume")
def resume_get(id: str, x_passcode: str | None = Header(None)):
    S = session(id, x_passcode)
    get_resume(S)
    return state(S)


@router.post("/api/v2/resume")
def resume_save(b: ResumeIn, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    old = get_resume(S)
    if len(json.dumps(b.resume)) > 200_000:
        raise HTTPException(400, "That resume is too large")
    try:
        S["v2"]["resume"] = validate(b.resume, old["meta"])
    except ValueError as ex:
        raise HTTPException(400, str(ex))
    return state(S)


@router.post("/api/v2/resume/tailor")
def resume_tailor(b: Ref, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    if not jobsdb.get(b.job_id):
        raise HTTPException(404, "No such job")
    get_resume(S)
    background(S, run_tailor, b.job_id)
    return state(S)


@router.get("/api/v2/resume/preview", response_class=HTMLResponse)
def resume_preview(id: str, x_passcode: str | None = Header(None)):
    return HTMLResponse(preview_html(get_resume(session(id, x_passcode))))


@router.post("/api/v2/resume/render")
def resume_render(b: Ref, x_passcode: str | None = Header(None)):
    S = session(b.id, x_passcode)
    r = get_resume(S)
    d = agent.OUT / S["id"]
    d.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", (r["basics"]["name"] or "resume").lower()).strip("-")[:30] or "resume"
    job = jobsdb.get(r["meta"]["job_id"]) if r["meta"].get("job_id") else None
    with agent._files_lock:  # PyMuPDF is not thread-safe
        files = render(r, d / f"Resume-{slug}-{r['meta']['template']}")
        x = cvmod.xray(d / files["pdf"], job["skills"] if job else None)
    S["files"].update(files.values())
    r["meta"].update(ats=x["ats_score"], ats_issues=x["issues"], keywords=x["keywords"], files=files)
    with _lock:
        rescore(S)  # the ATS score feeds every chance
    return {**state(S), **files, "ats": x["ats_score"], "xray": x}


@router.get("/api/v2/resume/json")
def resume_json(id: str, x_passcode: str | None = Header(None)):
    r = {k: v for k, v in get_resume(session(id, x_passcode)).items() if k != "meta"}
    r["$schema"] = "https://raw.githubusercontent.com/jsonresume/resume-schema/v1.0.0/schema.json"
    return Response(json.dumps(r, ensure_ascii=False, indent=2), media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="resume.json"'})
