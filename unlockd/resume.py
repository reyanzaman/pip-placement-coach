"""The v2 resume: JSON Resume (jsonresume.org) plus a design block (`meta`), one HTML template per design that feeds
both the live preview and the PDF (PyMuPDF Story), and a DOCX twin. All four designs are ATS-safe: one column,
standard headings, real text, no layout tables or images."""
import copy
import html
import io
import json
import re
from pathlib import Path
from string import Template

import docx
import pymupdf
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Mm, Pt, RGBColor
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
# name: (browser stack, PyMuPDF built-in fallback, [(regular, bold, italic, bold italic) font files: Windows, then Linux twins])
FONTS = {
    "Arial": ("Arial, 'Liberation Sans', Helvetica, sans-serif", "sans-serif",
              [("arial.ttf", "arialbd.ttf", "ariali.ttf", "arialbi.ttf"),
               ("LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationSans-Italic.ttf", "LiberationSans-BoldItalic.ttf")]),
    "Segoe UI": ("'Segoe UI', -apple-system, system-ui, 'Helvetica Neue', Arial, sans-serif", "sans-serif",
                 [("segoeui.ttf", "segoeuib.ttf", "segoeuii.ttf", "segoeuiz.ttf")]),
    "Trebuchet MS": ("'Trebuchet MS', 'Lucida Grande', 'Segoe UI', sans-serif", "sans-serif",
                     [("trebuc.ttf", "trebucbd.ttf", "trebucit.ttf", "trebucbi.ttf")]),
    "Georgia": ("Georgia, 'Times New Roman', serif", "serif", [("georgia.ttf", "georgiab.ttf", "georgiai.ttf", "georgiaz.ttf")]),
    "Garamond": ("Garamond, 'EB Garamond', 'Times New Roman', serif", "serif", [("GARA.TTF", "GARABD.TTF", "GARAIT.TTF", "")]),
    "Times New Roman": ("'Times New Roman', 'Liberation Serif', Times, serif", "serif",
                        [("times.ttf", "timesbd.ttf", "timesi.ttf", "timesbi.ttf"),
                         ("LiberationSerif-Regular.ttf", "LiberationSerif-Bold.ttf", "LiberationSerif-Italic.ttf", "LiberationSerif-BoldItalic.ttf")]),
}  # Calibri, Cambria and Palatino are left out: their ligatures come out of the PDF as junk characters an ATS can't read
OLD_FONTS = {"Inter": "Segoe UI", "Roboto": "Arial", "Source Serif": "Georgia"}  # names saved by earlier versions
FONT_DIRS = [Path("C:/Windows/Fonts"), Path("/usr/share/fonts"), Path("/usr/local/share/fonts")]
PRESETS = {"classic": ("Georgia", "#1f3a5f"), "modern": ("Segoe UI", "#1d4ed8"),  # each design's own font + accent
           "compact": ("Arial", "#0f766e"), "elegant": ("Garamond", "#7a2e3a")}
UPPER = {"modern": ("h2",), "compact": ("h2",), "elegant": ("h2",)}  # MuPDF ignores text-transform, so the PDF gets real capitals
SEPARATORS = {"classic": " | ", "modern": "  ·  ", "compact": "  |  ", "elegant": "  ·  "}  # contact line
SECTIONS = ("summary", "work", "projects", "education", "skills", "certificates", "languages")
HEADINGS = {"summary": "Summary", "work": "Experience", "projects": "Projects", "education": "Education",
            "skills": "Skills", "certificates": "Certifications", "languages": "Languages"}
MARGINS = {"classic": (54, 46), "modern": (46, 38), "compact": (36, 30), "elegant": (60, 50)}  # PDF points (x, y)
BLEED = {"modern"}  # header band runs to the page edges; content is padded instead of the page
DEFAULT_META = {"template": "classic", "accent": PRESETS["classic"][1], "font": PRESETS["classic"][0], "size": 10.5, "spacing": 1.0,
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
    m["font"] = OLD_FONTS.get(m["font"], m["font"])
    if "font" in new:
        new = {**new, "font": OLD_FONTS.get(new["font"], new["font"])}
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
_FONT_CACHE: dict[str, tuple[Path, tuple] | None] = {}


def font_files(name: str) -> tuple[Path, tuple] | None:
    """(folder, file names) of a font on this machine, or None to fall back to PyMuPDF's built-in fonts (e.g. in Docker)."""
    if name not in _FONT_CACHE:
        _FONT_CACHE[name] = None
        for files in FONTS[name][2]:
            for root in FONT_DIRS:
                hits = list(root.rglob(files[0]))[:1] if root.is_dir() and root.name != "Fonts" else [root / files[0]]
                if hits and hits[0].is_file() and (hits[0].parent / files[1]).is_file():
                    _FONT_CACHE[name] = (hits[0].parent, files)
                    break
            if _FONT_CACHE[name]:
                break
    return _FONT_CACHE[name]


def _mix(hex_: str, other: str, t: float) -> str:
    a, b = (tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) for h in (hex_, other))
    return "#" + "".join(f"{round(x + (y - x) * t):02x}" for x, y in zip(a, b))


BASE_CSS = """body { margin: 0; font-family: $font; font-size: ${size}pt; line-height: $lh; color: #1f2328; }
h1, h2, p, ul { margin: 0; padding: 0; }
ul { padding-left: 13pt; margin-top: 1pt; }
li { margin: 0 0 ${li}pt 0; }
.item { margin: 0 0 ${gap}pt 0; }
.sub { color: #57606a; }
.date, .c { white-space: nowrap; }
.skill { margin: 0 0 ${li}pt 0; }
"""
PDF_CSS = "table.row { width: 100%; border-collapse: collapse; } table.row td { padding: 0; vertical-align: top; } td.date { text-align: right; padding-left: 12pt; }"
PREVIEW_CSS = ".row { display: flex; justify-content: space-between; align-items: baseline; gap: 12pt; } .row .date { flex: none; }"


def _css(meta: dict, for_pdf: bool) -> str:
    size, sp, t, accent = float(meta["size"]), float(meta["spacing"]), meta["template"], meta["accent"]
    name = OLD_FONTS.get(meta["font"], meta["font"]) if OLD_FONTS.get(meta["font"], meta["font"]) in FONTS else "Arial"
    face, font = "", FONTS[name][0]
    if for_pdf:
        found = font_files(name)
        font = "ResumeFont" if found else FONTS[name][1]
        if found:
            for f, extra in zip(found[1], ("", "font-weight: bold;", "font-style: italic;", "font-weight: bold; font-style: italic;")):
                if f:
                    face += f"@font-face {{ font-family: ResumeFont; src: url({f}); {extra} }}\n"
    mx, my = MARGINS[t]
    z = {f"s{k}": f"{size * k / 100:.1f}" for k in (85, 92, 100, 108, 115, 125, 140, 200, 220, 240)}
    v = dict(font=font, size=f"{size:g}", lh=f"{1.32 * sp:.2f}", gap=f"{7 * sp:.1f}", half=f"{3.5 * sp:.1f}", li=f"{1.2 * sp:.1f}",
             sec=f"{13 * sp:.1f}", accent=accent, tint=_mix(accent, "#ffffff", 0.9), soft=_mix(accent, "#ffffff", 0.72),
             dark=_mix(accent, "#000000", 0.25), mx=f"{mx}", my=f"{my}", **z)
    css = Template(BASE_CSS + (TEMPLATES_DIR / f"{t}.css").read_text(encoding="utf-8")).substitute(v)
    return face + css + (PDF_CSS if for_pdf else PREVIEW_CSS)


def bare(url: str) -> str:
    """How a link is printed: no scheme, no www, no trailing slash (an ATS still reads it as a link)."""
    return re.sub(r"^https?://(www\.)?", "", url or "").rstrip("/")


def body_html(r: dict, pdf: bool = False) -> str:
    """One reading order for every design: header, then each section top to bottom. Dates sit on the right of their
    title row; the PDF does that with a borderless two-cell row (an ATS reads it as 'title  date'), the browser with flex."""
    e = html.escape
    b, m = r["basics"], r["meta"]
    joined = lambda *xs, s=", ": s.join(x for x in xs if x)  # noqa: E731
    dates = lambda x: " – ".join(d for d in (x.get("startDate"), x.get("endDate")) if d)  # noqa: E731
    ul = lambda xs: "<ul>" + "".join(f"<li>{e(x)}</li>" for x in xs if x) + "</ul>" if any(xs) else ""  # noqa: E731
    sub = lambda s: f'<p class="sub">{e(s)}</p>' if s else ""  # noqa: E731
    up = lambda tag, s: s.upper() if pdf and tag in UPPER.get(m["template"], ()) else s  # noqa: E731

    def row(main: str, d: str) -> str:
        if pdf:
            return (f'<table class="row"><tr><td class="t"><b>{e(main)}</b></td>'
                    f'{f"<td class=date>{e(d)}</td>" if d else ""}</tr></table>')
        return f'<div class="row"><b class="t">{e(main)}</b>{f"<span class=date>{e(d)}</span>" if d else ""}</div>'
    contact = [b["email"], b["phone"], joined(b["location"].get("city"), b["location"].get("countryCode")), bare(b["url"]),
               *[bare(p["url"]) for p in b["profiles"]]]
    sep = e(SEPARATORS.get(m["template"], " | "))
    h = [f'<div class="head"><h1>{e(up("h1", b["name"] or "Your Name"))}</h1>',
         f'<p class="label">{e(b["label"])}</p>' if b["label"] else "",
         f'<p class="contact">{sep.join(f"<span class=c>{e(c)}</span>" for c in contact if c)}</p></div><div class="main">']
    for sec in m["sections"]:
        items = r.get(sec)
        if sec == "summary":
            if b["summary"]:
                h.append(f'<div class="sec"><h2>{up("h2", "Summary")}</h2><p class="summary">{e(b["summary"])}</p></div>')
            continue
        if not items:
            continue
        h.append(f'<div class="sec"><h2>{up("h2", HEADINGS[sec])}</h2>')
        for x in items:
            if sec == "work":
                if m["template"] == "compact":
                    h.append(f'<div class="item">{row(joined(x["position"], x["name"], s=" — "), dates(x))}{sub(x["location"])}')
                else:
                    h.append(f'<div class="item">{row(x["position"] or x["name"], dates(x))}{sub(joined(x["name"] if x["position"] else "", x["location"]))}')
                h.append(f'{"<p>" + e(x["summary"]) + "</p>" if x["summary"] else ""}{ul(x["highlights"])}</div>')
            elif sec == "projects":
                h.append(f'<div class="item">{row(x["name"], dates(x))}{sub(bare(x["url"]))}{"<p>" + e(x["description"]) + "</p>" if x["description"] else ""}'
                         f'{ul(x["highlights"])}{"<p class=tools><i>Tools:</i> " + e(", ".join(x["keywords"])) + "</p>" if x["keywords"] else ""}</div>')
            elif sec == "education":
                degree = joined(x["studyType"], x["area"], s=" in ")
                if m["template"] == "compact":
                    h.append(f'<div class="item">{row(joined(degree, x["institution"], s=" — "), dates(x))}')
                else:
                    h.append(f'<div class="item">{row(degree or x["institution"], dates(x))}{sub(x["institution"] if degree else "")}')
                h.append(f'{"<p>" + e(x["score"]) + "</p>" if x["score"] else ""}{ul(x["courses"])}</div>')
            elif sec == "skills":
                name = "" if x["name"].lower() in ("skills", "") else f"<b>{e(x['name'])}:</b> "
                h.append(f'<p class="skill">{name}{e(", ".join(k for k in x["keywords"] if k))}</p>')
            elif sec == "certificates":
                h.append(f'<p class="skill"><b>{e(x["name"])}</b>{e(", " + joined(x["issuer"], x["date"])) if x["issuer"] or x["date"] else ""}</p>')
            elif sec == "languages":
                h.append(f'<p class="skill"><b>{e(x["language"])}</b>{e(" — " + x["fluency"]) if x["fluency"] else ""}</p>')
        h.append("</div>")
    return "".join(h) + "</div>"


def preview_html(r: dict) -> str:
    t = r["meta"]["template"]
    mx, my = MARGINS[t]
    pad = f"0 0 {my}pt" if t in BLEED else f"{my}pt {mx}pt"
    page = ("html{background:#e9eaee}body{background:#fff;width:210mm;min-height:297mm;margin:16px auto;"
            f"padding:{pad};box-sizing:border-box;box-shadow:0 1px 3px rgba(0,0,0,.08),0 8px 28px rgba(0,0,0,.10)}}")
    return (f"<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\"><title>{html.escape(r['basics']['name'] or 'Resume')}</title>"
            f"<style>{_css(r['meta'], False)}{page}</style></head><body>{body_html(r)}</body></html>")


def render(r: dict, out_base: Path) -> dict:
    """PDF (same HTML and CSS as the preview, fonts embedded when the machine has them) and DOCX. Returns the file names."""
    m = r["meta"]
    pdf, dx = out_base.with_suffix(".pdf"), out_base.with_suffix(".docx")
    found = font_files(OLD_FONTS.get(m["font"], m["font"])) if OLD_FONTS.get(m["font"], m["font"]) in FONTS else None
    story = pymupdf.Story(html=body_html(r, pdf=True), user_css=_css(m, True), archive=pymupdf.Archive(str(found[0])) if found else None)
    buf = io.BytesIO()  # in memory: on Windows the writer keeps a file locked until it is garbage-collected
    writer = pymupdf.DocumentWriter(buf)
    mx, my = MARGINS[m["template"]]
    bleed = m["template"] in BLEED
    more, rect, first = True, pymupdf.paper_rect("a4"), True
    while more:
        dev = writer.begin_page(rect)
        more, _ = story.place(rect + (0 if bleed else mx, 0 if bleed and first else my, 0 if bleed else -mx, -my))
        story.draw(dev)
        writer.end_page()
        first = False
    writer.close()
    with pymupdf.open(stream=buf.getvalue(), filetype="pdf") as doc:
        if found:  # embedded system font: keep only the glyphs used, then make its text layer plain
            try:
                doc.subset_fonts()
            except Exception:  # noqa: BLE001  a bigger file is fine; a failed render is not
                pass
            _fix_text_layer(doc)
        doc.set_metadata({"title": f"{r['basics']['name'] or 'Resume'} – Resume", "author": r["basics"]["name"], "creator": "Pip"})
        pdf.write_bytes(doc.tobytes(garbage=3, deflate=True))
    _docx(r, dx)
    return {"pdf": pdf.name, "docx": dx.name}


FIX_UNI = {0x00AD: "-", 0x2010: "-", 0x2011: "-", 0x00A0: " ", 0xFB00: "ff", 0xFB01: "fi", 0xFB02: "fl", 0xFB03: "ffi", 0xFB04: "ffl"}


def _uni(h: str) -> str:
    """A ToUnicode destination: UTF-16BE, or (as MuPDF writes past U+FFFF) a bare code point."""
    return bytes.fromhex(h).decode("utf-16-be", "replace") if len(h) % 4 == 0 and len(h) > 4 else chr(int(h, 16))


def _fix_text_layer(doc) -> None:
    """Embedded fonts share one glyph between '-' and the soft hyphen, and between space and no-break space, and MuPDF's
    ToUnicode map picks the odd one; ligatures come out as one character. Rewrite each map so the text an ATS
    extracts is plain: '-', ' ', 'fi'."""
    for x in range(1, doc.xref_length()):
        tu = doc.xref_get_key(x, "ToUnicode")
        if tu[0] != "xref":
            continue
        ref = int(tu[1].split()[0])
        cmap = doc.xref_stream(ref).decode("latin-1")
        m: dict[int, str] = {}
        for blk in re.findall(r"beginbfrange(.*?)endbfrange", cmap, re.S):
            for lo, hi, dst in re.findall(r"<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>", blk):
                base = _uni(dst)
                for i in range(int(hi, 16) - int(lo, 16) + 1):
                    m[int(lo, 16) + i] = base[:-1] + chr(ord(base[-1]) + i)
        for blk in re.findall(r"beginbfchar(.*?)endbfchar", cmap, re.S):
            for src, dst in re.findall(r"<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>", blk):
                m[int(src, 16)] = _uni(dst)
        if not m or not any(ord(c) in FIX_UNI for v in m.values() for c in v):
            continue
        pairs = [(k, "".join(FIX_UNI.get(ord(c), c) for c in v)) for k, v in sorted(m.items())]
        body = "".join(f"{len(chunk)} beginbfchar\n" + "".join(f"<{k:04x}> <{v.encode('utf-16-be').hex()}>\n" for k, v in chunk) + "endbfchar\n"
                       for chunk in (pairs[i:i + 100] for i in range(0, len(pairs), 100)))
        head, tail = cmap.split("endcodespacerange", 1)[0] + "endcodespacerange\n", "endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n"
        doc.update_stream(ref, (head + body + tail).encode("latin-1"))


def _p_border(p, side: str, size_pt: float, color: str, space: int = 1) -> None:
    ppr = p._p.get_or_add_pPr()
    bdr = ppr.find(qn("w:pBdr"))
    if bdr is None:
        bdr = OxmlElement("w:pBdr")
        ppr.append(bdr)
    el = OxmlElement(f"w:{side}")
    for k, val in (("val", "single"), ("sz", str(int(size_pt * 8))), ("space", str(space)), ("color", color.lstrip("#"))):
        el.set(qn(f"w:{k}"), val)
    bdr.append(el)


def _p_shade(p, fill: str) -> None:
    el = OxmlElement("w:shd")
    for k, val in (("val", "clear"), ("color", "auto"), ("fill", fill.lstrip("#"))):
        el.set(qn(f"w:{k}"), val)
    p._p.get_or_add_pPr().append(el)


def _docx(r: dict, path: Path) -> None:
    """The Word twin of each design: same header treatment, heading style, right-aligned dates (a right tab stop),
    real bullets and Heading styles, so it stays ATS-friendly."""
    m, b, t = r["meta"], r["basics"], r["meta"]["template"]
    size, accent = float(m["size"]), m["accent"]
    font = OLD_FONTS.get(m["font"], m["font"])
    rgb = lambda h: RGBColor.from_string(h.lstrip("#").upper())  # noqa: E731
    d = docx.Document()
    sec = d.sections[0]
    sec.page_width, sec.page_height = Mm(210), Mm(297)
    mx, my = MARGINS[t]
    sec.left_margin = sec.right_margin = Pt(mx)
    sec.top_margin = sec.bottom_margin = Pt(my)
    width = Mm(210) - Pt(2 * mx)
    st = d.styles["Normal"]
    st.font.name, st.font.size = font, Pt(size)
    if st.element.rPr is not None and st.element.rPr.rFonts is not None:
        st.element.rPr.rFonts.set(qn("w:eastAsia"), font)
    st.paragraph_format.space_after, st.paragraph_format.line_spacing = Pt(0), 1.1 * float(m["spacing"])
    centred = t in ("classic", "elegant")

    def para(text="", *, bold=False, italic=False, color=None, pt=None, align=None, caps=False, after=0.0, style=None):
        p = d.add_paragraph(style=style)
        p.paragraph_format.space_after = Pt(after)
        if align:
            p.alignment = align
        if text:
            run = p.add_run(text)
            run.bold, run.italic, run.font.all_caps = bold, italic, caps
            if color:
                run.font.color.rgb = rgb(color)
            if pt:
                run.font.size = Pt(pt)
        return p
    # header
    ink = "#ffffff" if t == "modern" else accent if t == "compact" else "#1f2328"
    align = WD_ALIGN_PARAGRAPH.CENTER if centred else None
    contact = SEPARATORS[t].join(c for c in [b["email"], b["phone"], ", ".join(x for x in (b["location"].get("city"), b["location"].get("countryCode")) if x),
                                            bare(b["url"]), *[bare(p["url"]) for p in b["profiles"]]] if c)
    lines = [para(b["name"] or "Your Name", bold=t != "elegant", color=ink, pt=size * (2.4 if t == "elegant" else 2.2 if t != "compact" else 2.0),
                  align=align)]
    if b["label"]:
        lines.append(para(b["label"], italic=t == "elegant", bold=t == "modern", color="#ffffff" if t == "modern" else accent if t != "compact" else "#57606a",
                          pt=size * 1.15, align=align))
    lines.append(para(contact, color=_mix(accent, "#ffffff", 0.8) if t == "modern" else "#57606a", pt=size * 0.92, align=align, after=10))
    if t == "modern":
        for p in lines:
            _p_shade(p, accent)
    elif t == "compact":
        _p_border(lines[-1], "bottom", 2, accent, 4)
    elif t == "elegant":
        _p_border(lines[-1], "bottom", 0.75, accent, 6)

    def head(text):
        hd = d.add_heading(level=1)
        hd.paragraph_format.space_before, hd.paragraph_format.space_after = Pt(12 * float(m["spacing"])), Pt(4)
        if t == "elegant":
            hd.alignment = WD_ALIGN_PARAGRAPH.CENTER
        run = hd.add_run(text)
        run.font.name, run.font.all_caps, run.bold = font, t != "classic", t != "elegant"
        run.font.size = Pt(size * (1.0 if t == "compact" else 1.15))
        run.font.color.rgb = rgb("#1f2328" if t == "classic" else accent)
        if t == "classic":
            _p_border(hd, "bottom", 1.5, "#1f2328")
        elif t == "modern":
            _p_shade(hd, _mix(accent, "#ffffff", 0.9))
            _p_border(hd, "left", 3, accent, 4)
        elif t == "compact":
            _p_border(hd, "bottom", 0.5, "#d0d7de")

    def item(title, when, subline, lines):
        p = para(after=0)
        p.paragraph_format.tab_stops.add_tab_stop(width, WD_TAB_ALIGNMENT.RIGHT)
        p.add_run(title).bold = True
        if when:
            run = p.add_run("\t" + when)
            run.italic = t == "elegant"
            run.font.color.rgb = rgb(accent if t == "modern" else "#57606a")
        if subline:
            para(subline, italic=t in ("classic", "elegant"), color="#57606a")
        for ln in lines:
            if ln:
                para(ln, style="List Bullet")
        d.paragraphs[-1].paragraph_format.space_after = Pt(6 * float(m["spacing"]))
    joined = lambda *xs, s=", ": s.join(x for x in xs if x)  # noqa: E731
    dates = lambda x: " – ".join(v for v in (x.get("startDate"), x.get("endDate")) if v)  # noqa: E731
    for s in m["sections"]:
        if s == "summary":
            if b["summary"]:
                head("Summary")
                para(b["summary"])
            continue
        if not r.get(s):
            continue
        head(HEADINGS[s])
        for x in r[s]:
            if s == "work":
                title, sub = ((joined(x["position"], x["name"], s=" — "), x["location"]) if t == "compact"
                              else (x["position"] or x["name"], joined(x["name"] if x["position"] else "", x["location"])))
                item(title, dates(x), sub, ([x["summary"]] if x["summary"] else []) + x["highlights"])
            elif s == "projects":
                item(x["name"], dates(x), bare(x["url"]), [x["description"], *x["highlights"], "Tools: " + ", ".join(x["keywords"]) if x["keywords"] else ""])
            elif s == "education":
                degree = joined(x["studyType"], x["area"], s=" in ")
                title, sub = ((joined(degree, x["institution"], s=" — "), "") if t == "compact"
                              else (degree or x["institution"], x["institution"] if degree else ""))
                item(title, dates(x), sub, [x["score"], *x["courses"]])
            else:
                p = para(after=1.5)
                lead, rest = {"skills": ("" if x.get("name", "").lower() in ("skills", "") else x["name"] + ": ", ", ".join(k for k in x.get("keywords", []) if k)),
                              "certificates": (x.get("name", ""), ", " + joined(x.get("issuer", ""), x.get("date", "")) if x.get("issuer") or x.get("date") else ""),
                              "languages": (x.get("language", ""), " — " + x["fluency"] if x.get("fluency") else "")}[s]
                if lead:
                    p.add_run(lead).bold = True
                p.add_run(rest)
    d.core_properties.title, d.core_properties.author = f"{b['name'] or 'Resume'} – Resume", b["name"]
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
