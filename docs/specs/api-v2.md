# Pip v2 API contract (front end ↔ Python)

All routes live on the FastAPI app (`unlockd/server.py`, port 8000).

**Proxying:** the Next.js app (`web/`, port 3000) proxies `/api/*`, `/files/*`, `/demo/*` and `/agui` to it through `next.config` rewrites. The browser only ever talks to port 3000, so one tunnel URL is enough.

**Auth:** every call sends the header `X-Passcode` (the empty string when unset), plus the session `id`. An error returns `{detail: str}` with a 4xx status.

## Session state (GET /api/v2/state?id=…) — the single source of truth the UI renders

The page polls it every second while `busy` is true, otherwise after each action.

```jsonc
{
  "stage": "brief|search|jobs|analysis|prepare|projects|cv|interview|apply",
  "busy": false,
  "steps": [{"tool": "search_jsearch", "label": "Searching Google Jobs (Malaysia)", "state": "running|done|error|blocked", "summary": ""}],
  "profile": {"name": "", "email": "", "phone": "", "headline": "",
              "links": {"linkedin": "", "github": "", "portfolio": ""},
              "location": {"label": "Sepang, Malaysia", "lat": 2.83, "lon": 101.7},
              "radius_km": 40, "remote_ok": true, "anywhere": false,
              "countries": ["Malaysia"], "work_rights": ["Malaysia"], "roles": ["Data analyst"],
              "job_type": "internship|full-time|part-time|any", "salary_min": 0, "start_date": "2027-03",
              "months_experience": 0, "has_degree": true,
              "skills": [{"key": "python", "skill": "Python", "evidence": "CV: …"}]},
  "jobs": [JobCard],
  "selected": ["job_id"],
  "analysis": Analysis | null,
  "plan": {"job_id": "apply|prepare"},
  "course": {"job_id": "", "status": "idle|queued|running|succeeded|failed", "progress": 0, "message": "",
             "url": "", "embed_url": "", "scenes": 0, "checkpoints": {"sql": 80}},
  "projects": [Project],
  "resume": Resume,
  "applications": {"job_id": Application},
  "interview": {"job_id": {"readiness": 0, "turns": 0}},
  "spend_usd": 0.0, "model": "gemini-3.8-flash"
}
```

### JobCard
```jsonc
{"id": "js-…", "title": "", "company": "", "logo": "", "location": "", "country": "Malaysia", "lat": 3.1, "lon": 101.6,
 "distance_km": 12.4, "remote": false, "url": "", "source": "Google Jobs via JSearch (LinkedIn)", "posted": "2026-12-09",
 "salary": "", "fit": 0.67, "have": ["Python"], "missing": ["SQL"], "scam_flags": [],
 "chance": 6.1, "band": "Maybe", "grade": 3.2, "stops": [], "apply_kind": "form|email|external"}
```

### Analysis (after POST /api/v2/select)
```jsonc
{"radar": [{"skill": "SQL", "you": 0, "need": 3}],          // need: 3 critical, 2 high, 1 preferred (max over the selected jobs); you: 0 none, 1 listed, 3 proven
 "summary": {"jobs": 4, "avg_now": 7.2, "avg_prepared": 27.5, "gaps": 5, "prep_days": 11},
 "experience": {"months": 6, "needed_months": 0}, "strengths": ["Python (proven by 2 projects)"],
 "decisions": {"job_id": {"now": Chance, "prepared": Chance, "gain": 21.0,
                          "drivers": [{"label": "Skill match", "gain": 12.1}],
                          "gaps": [{"skill": "SQL", "importance": "critical"}], "prep_days": 8}}}
```
`Chance` is the output of `unlockd/chance.py` `chance()`: fit, grade, band, chance, range, stops, and factors[{key, label, score, weight, points}].

### Project
```jsonc
{"id": "p1", "title": "", "skills": ["SQL"], "brief": "", "steps": [{"title": "", "detail": ""}], "status": "todo|building|done|published",
 "repo_url": "", "pages_url": "", "cv_line": ""}
```

### Resume
This is JSON Resume (jsonresume.org schema) with a design block:
```jsonc
{"basics": {"name": "", "label": "", "email": "", "phone": "", "url": "", "summary": "", "location": {"city": "", "countryCode": ""},
            "profiles": [{"network": "GitHub", "url": ""}]},
 "work": [{"name": "", "position": "", "startDate": "", "endDate": "", "highlights": [""]}],
 "education": [{"institution": "", "studyType": "", "area": "", "startDate": "", "endDate": "", "score": ""}],
 "projects": [{"name": "", "description": "", "url": "", "highlights": [""], "keywords": [""]}],
 "skills": [{"name": "", "keywords": [""]}], "certificates": [], "languages": [{"language": "", "fluency": ""}],
 "meta": {"template": "classic|modern|compact|elegant", "accent": "#1d4ed8", "font": "Georgia|Garamond|Times New Roman|Arial|Segoe UI|Trebuchet MS",
          "size": 10.5, "spacing": 1.0, "sections": ["summary", "work", "projects", "education", "skills"],
          "job_id": ""}}
```

### Application
```jsonc
{"job": JobCard, "status": "draft|filling|awaiting_approval|submitted|failed|manual",
 "cover_letter": "", "email": {"to": "", "subject": "", "body": "", "mailto": ""},
 "answers": [{"field": "Why do you want this role?", "value": ""}],
 "files": {"pdf": "CV-x.pdf", "docx": "CV-x.docx", "letter_pdf": ""},
 "screens": ["shot-1.png"],               // served from /files/<sid>/<name>; the newest is last
 "log": ["Opened listing", "Filled 9 fields", "Waiting for your approval"], "error": ""}
```

## Actions

| Route | Body | Effect |
|---|---|---|
| `POST /api/session` | – | new session (exists) |
| `POST /api/v2/brief` | multipart: `id`, `prefs` (JSON of the profile fields above, without skills), `cv?`, `linkedin?` (PDF), `extra?` (other profile PDF), `github` (username or repo URL), `portfolio` (URL) | reads documents and links; stage → `brief`; returns state with `profile.skills` for the user to check |
| `POST /api/v2/search` | `{id, remove: [skill keys]}` | confirms the skills, starts the background search over every source, then scores each job; stage `search` → `jobs` |
| `POST /api/v2/select` | `{id, job_ids}` | builds the Analysis; stage → `analysis` |
| `POST /api/v2/plan` | `{id, choices: {job_id: "apply" \| "prepare"}}` | jobs set to "prepare" go through course → projects; stage → `prepare`, or `cv` if all are "apply" |
| `POST /api/v2/course` | `{id, job_id}` | starts OpenMAIC generation for that job's gaps (falls back to Pip's built-in mini-course when OpenMAIC is unreachable) |
| `POST /api/v2/course/cast` | `{id}` | picks (once per session) the random, region-matched classroom cast: counsellor, classmates and reviewer; returns the state |
| `POST /api/v2/checkpoint` | `{id, skill, answers: [{q, a}]}` | AI-graded checkpoint quiz; stores a score in `course.checkpoints`; a score of 70+ marks the skill as proven ("Pip course checkpoint") |
| `POST /api/v2/quiz` | `{id, skill}` | returns `{questions: [{q, kind: "mcq\|short", options?}]}` for a checkpoint |
| `POST /api/v2/projects/publish` | `{id, project_id, token, repo, private}` | creates a GitHub repo with README, starter code and a Pages site; adds the evidence; rescoring |
| `POST /api/v2/projects/done` | `{id, project_id, repo_url}` | the user built it themselves: Pip reviews the repo (existing `review_repo`) and rescores |
| `GET /api/v2/resume?id` / `POST /api/v2/resume` | `{id, resume}` | get, or save the user's edits (validated) |
| `POST /api/v2/resume/tailor` | `{id, job_id}` | AI-tailored resume for the job (no-invention guard) |
| `POST /api/v2/resume/render` | `{id}` | renders PDF + DOCX for the current resume and meta; returns `{pdf, docx, ats}` |
| `GET /api/v2/resume/preview?id` | – | HTML preview (same template the PDF uses), shown in an iframe |
| `GET /api/v2/resume/json?id` | – | JSON Resume download (for the Reactive Resume import) |
| `POST /api/v2/apply/prepare` | `{id, job_ids}` | cover letter, answers, email and files per job; status `draft` |
| `POST /api/v2/apply/fill` | `{id, job_id}` | **local only:** Playwright opens the listing, fills the form, streams screenshots, stops before submit → `awaiting_approval` |
| `POST /api/v2/apply/submit` | `{id, job_id}` | **only from the user's click:** presses the final submit → `submitted` |
| `POST /api/v2/apply/status` | `{id, job_id, status}` | the user submitted it themselves, or tracking (`manual`, `submitted`, `interview`, `offer`, `rejected`) |
| `POST /agui` | AG-UI RunAgentInput | "Ask Pip" chat, mock interview and Q&A. Streams text plus A2UI surfaces (tool result `{a2ui_operations: […]}`) |
| `POST /api/tts` | `{id, text, voice}` | WAV (exists) |

## Competitive interview (unlockd/arena.py)

The user and three AI rivals with similar profiles answer the same four questions. A blind panel scores them, and code picks the winner. `state.arena` holds:

```jsonc
{"job_id": "", "title": "", "company": "", "where": "", "year": "2026",
 "interviewer": {"name": "", "title": "", "style": "", "voice": "Achird"},
 "candidates": [{"key": "user", "name": "Aina", "you": true},
                {"key": "rival_strong|rival_peer|rival_talker", "name": "", "background": "", "months": 4, "skills": [""], "style": "", "voice": "Puck|Leda|Sulafat"}],
 "questions": [{"kind": "behavioural|technical|situational|why", "text": ""}],
 "turn": 0, "status": "answering|judging|done",
 "rounds": [{"q": {...}, "answers": {"user": "", "rival_strong": "", "rival_peer": "", "rival_talker": ""},
             "delivery": {"spoken": true, "words": 80, "fillers": 2, "wpm": 140, "pace": "good"},
             "probes": {"rival_peer": {"q": "", "a": ""}}, "asks": [{"to": "rival_strong", "q": "", "a": ""}],
             "challenge": {"from": "rival_talker", "q": "", "a": null, "status": "running|ready|error"}}],
 "result": {"winner": "Wei Ming", "you_won": false, "rank": 4, "market_note": "",
            "board": [{"key": "", "name": "", "you": false, "total": 87.5,
                       "criteria": [{"key": "content|fit|technical|communication", "label": "", "score": 9}],
                       "strength": "", "weakness": "", "notes": ["one line per question"], "tips": ["", "", ""]}],
            "why": [{"vs": "Aishah", "you": false, "margin": 9.5, "edges": ["Answer quality: 9 vs 8"]}]}}
```

| Route | Body | Effect |
|---|---|---|
| `POST /api/v2/arena/start` | `{id, job_id}` | builds the rivals, the interviewer and 4 questions (about 7 s). Names, genders, voices and personas (`persona: {vibe, traits}`) are drawn in code from per-country pools; `est_minutes` is computed |
| `POST /api/v2/arena/answer` | `{id, answer, seconds?, spoken?, probed?}` | the user's answer to the current question. Rivals' answers were prepared in the background when the question was shown, so they come back at once. A vague first answer may instead return `{probe}` (the interviewer cuts in, decided in code, at most 2 per interview); resend with `probed: true`. After the last question status is `judging`. Already finished: returns the state with `finished: true` |
| `POST /api/v2/arena/ask` | `{id, key, question}` | the user questions a rival about the latest round (once per rival per round, 3 per interview); the reply joins that rival's transcript for the blind judge |
| `POST /api/v2/arena/reply` | `{id, answer}` | the user's reply when a rival questioned them (`rounds[i].challenge`, ~15% of interviews, code-decided); empty = declined |
| `POST /api/v2/arena/judge` | `{id}` | the verdict once status is `judging` (called by the page after the last round; safe to retry on 503) |
| `GET /api/v2/arena?id` | – | `{arena}` |

A 503 response means the AI service is busy. The UI keeps the typed answer and offers "Send again".

The regular interview stays the Pip chat mock interview: `/agui`, "Run a mock interview for job <id>".
