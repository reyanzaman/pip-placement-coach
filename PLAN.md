# Unlockd — plan for the XMUM AI Agent Innovation Competition 2026

> Tagline: **"Don't just apply. Unlock."**
> An AI career agent that interviews the student first, finds internships they qualify for, shows which project would open up the most new ones, prepares a machine-readable CV and a full application for each company, and coaches them through that company's interviews. The student always presses Submit.

---

## 0. Competition facts that shape the plan

| Rule from the handbook | What it means for us |
|---|---|
| **Submission deadline: 16 Dec 2026**, no changes after submitting. Shortlist on 18 Dec. **Final on 20 Dec** | **16 days.** Features are split into Must / Should / Could (section 11) so a working prototype is always ready to submit |
| Submit: slides, a working prototype with access details, optional Word proposal | Do all three. Give judges a hosted link with a passcode |
| **10-minute pitch + 5-minute Q&A, in English** | Demo in English. Mention Malay/Mandarin support, don't demo it |
| **No personal, non-public or confidential (PNC) data** in the project, materials or demo | **Synthetic CVs and personas only.** No LinkedIn scraping. Public job listings are fine |
| Disclose all tools and platforms | "Built with" slide |
| **RM150 refund, AI API costs only**, with receipt, proof of payment and usage screenshot, by 29 Dec | One pay-as-you-go AI provider with invoices. Everything else on free tiers. Spending cap in code |
| Themes: Education, Workplace Productivity, Information Management | Lead with **Education** |
| Stakeholder engagement encouraged | **Email XMUM Career Services this week** (careerservices@xmu.edu.my) for an interview and a pilot letter |

### Marking scheme and our answer

| Category (weight) | Our answer |
|---|---|
| **Problem (20)** | *XMUM undergraduates looking for their required internship don't know which listings they qualify for, what to build to qualify for more, or how to get through a specific company's hiring process.* Backed by a student survey and the Career Services interview |
| **Innovation (20)** | **Unlock engine** (counts real jobs each project opens up) + **ATS X-ray** (shows how a hiring system reads your CV, before and after) + **company-specific coaching** (mock interview built from that company's listing and hiring process) |
| **Functionality (25)** | Agent that asks before it acts: it can't search until it has the information it needs (enforced in code). Live trace panel. Student approves every submission. Measured tests (section 9) |
| **Impact (20)** | Career Services pilot, ≈5 sen per full student journey, scales to any Malaysian university, cohort skill-gap dashboard for universities |
| **Presentation (15)** | Scripted live demo with a judge-chosen persona, recorded backup video, prepared Q&A answers |

---

## 1. Problem and users

- **Primary users:** XMUM undergraduates in years 2–3 looking for an internship. Computing and AI students first, but the skill list also covers business, communication and engineering roles. Includes international students, who also face work-permission requirements.
- **Pain points (to confirm in the survey):** many applications, few replies, no reason given; not knowing what to learn next; rewriting the CV for each job; CVs rejected by hiring software before a human reads them; no idea what a company's interview looks like; fake job scams.
- **Secondary user:** XMUM Career Services, who can't currently see which skills a cohort lacks compared with the market.

---

## 2. The student journey (agent behaviour)

The agent works in **six stages**. It never skips ahead: it asks questions until each stage's checklist is complete, and confirms what it understood before acting.

### Stage 1 — Intake: ask, then confirm

The agent holds a **readiness checklist** and asks for anything missing, one or two questions at a time, by voice or text:

| Item | Required? | How the agent asks / verifies |
|---|---|---|
| Target role(s) | Required | "What kind of internship? e.g. backend, data, marketing" |
| Location + commute radius | Required | "Search near your current location? How far can you travel, in km? Open to remote or hybrid?" Uses browser location only with permission |
| Start date + duration | Required | Matches the university's internship window |
| CV | Required, **or** skills + projects answered manually | No CV uploaded → "Can you upload your CV? A PDF or a photo works." No CV at all → asks for skills, projects, courses, then builds a profile from the answers |
| Skills and projects | Required | If the CV mentions none → "Have you done any projects, coursework or part-time work using X?" |
| LinkedIn | Optional | "Want to add your LinkedIn? Download your profile as a PDF (More → Save to PDF) and drop it here." (LinkedIn's sign-in API only shares name and email, not skills, so the PDF is the reliable route) |
| GitHub / portfolio | Optional | Reads public repos to find evidence of skills |
| Constraints | Asked | Nationality / work-permission status, expected allowance, languages (Mandarin is a real advantage for many Malaysian employers), CGPA if listings require it |

After extracting the profile, the agent **reads it back**: *"I found Python, SQL and a Flask project. Is that right? Anything missing?"* The student corrects it, and only then does the search start.

**Enforced in code, not just in the prompt:** `search_jobs` and `match` refuse to run until the checklist is complete, and they return the missing items so the agent asks about them. This is a strong point for the "appropriate autonomy and oversight" mark and an easy thing to show in Q&A.

### Stage 2 — Market search and match
- Live listings within the radius (section 4). Every job's required skills are extracted and normalised.
- **Ranked shortlist of companies** with: fit score, "why you fit" (with evidence from the CV), "what they want that you lack", what the company does, allowance, location and distance, and a **scam flag** where relevant.
- The agent asks: *"Want me to prepare an application for one of these, a few of them, or first look at how to qualify for more?"*

### Stage 3 — Unlock: projects that open up more jobs
- **Unlock engine:** "Build *X* → **+23 internships (+38%)**, including the 3 companies you starred."
- Project ideas are **portfolio-grade, not toy tutorials**. Each brief includes:
  - the problem it solves, with the tech stack taken from the target companies' own listings
  - scope that fits 1–2 weekends, with milestones
  - what makes it stand out: deployed demo link, README with screenshots, tests, one real metric
  - the exact CV bullet it will earn once finished
- **Company-targeted projects:** for a specific dream company, it suggests a project that mirrors that company's product area (for example, a payments reconciliation tool for a fintech).
- When the student pastes the finished repo link, the agent reviews it (public GitHub API), updates the profile and **re-scores live**.

### Stage 4 — Machine-readable (ATS-friendly) CV
Hiring software (applicant tracking systems, ATS) often discards CVs it can't read.
- One column, standard headings (Education, Experience, Projects, Skills), no tables, text boxes, icons or images in the body, standard fonts, real text (not a picture), dates in one consistent format.
- Exported as **both DOCX and PDF** (some portals only accept one).
- Tailored per company: wording mirrors the listing's keywords, but only where the student has evidence. **No invented skills or experience.**
- **ATS X-ray (a demo highlight):** the agent parses its own output the way an ATS would (PyMuPDF text extraction plus field detection) and shows a side-by-side: the student's original fancy two-column CV comes out garbled, the new one comes out clean, with a keyword-match score for the target job.

### Stage 5 — Application: prepared by the agent, submitted by the student
- For each chosen company the agent prepares an **application pack**: tailored CV, cover letter or email, answers to the listing's screening questions, and a checklist of what the portal needs.
- **Default: the student presses Submit.** The agent opens the company's apply page with everything ready to copy, or creates an email draft in the student's own mail app. It never logs in to job portals as the student.
- **Bulk mode only when the student asks for it.** When asked to "apply to all of them", the agent confirms first: *"Apply to all 8, or choose specific companies?"* It then shows one review screen listing every company and its tailored CV, and the student approves the batch. Bulk sending covers email applications only. Portal applications stay one click each by the student.
- **Tracker:** prepared → submitted → reply → interview → offer, with follow-up reminders (e.g. "No reply from Company X after 10 days. Want a polite follow-up email drafted?").

### Stage 6 — Get ready for the specific company
- **Company dossier:** what they build, recent news, team and tech stack, culture, and their **hiring process** stages (online test, technical interview, HR interview), taken from the company's careers page and public web results, with sources shown.
- **Voice mock interview** using that company's listing and process: behavioural (STAR method), technical questions on the listed stack, and "why us?". After each answer it scores clarity, structure and relevance and gives a better example answer. Ends with a readiness score and the 3 things to practise.
- **Acceptance process guidance:** what to expect after an offer — offer letter, the university's internship placement forms, supervisor details, allowance, and for international students a reminder to confirm work permission with the International Office before accepting.
- **Thank-you note** drafted after each interview.

---

## 3. Gaps found in the previous plan, and fixes

| Gap | Fix |
|---|---|
| Agent could act on incomplete information | Stage 1 checklist, enforced in code, plus read-back confirmation |
| "Connect LinkedIn" isn't possible as imagined (the API doesn't share skills) | LinkedIn PDF export, plus GitHub, plus manual questions |
| CV format not defined | ATS rules, DOCX + PDF, ATS X-ray self-check |
| No interview or company-process preparation | Stage 6 dossier, voice mock interview, acceptance guidance |
| Bulk applying undefined | Ask first, one approval screen, email only, portals stay manual |
| Only tech students covered | Skill list and project templates for business, communication and engineering roles (demo focuses on tech) |
| International student work permission and CGPA requirements ignored | Asked in intake and used as filters |
| **Job descriptions are untrusted text** (a listing could contain instructions aimed at the AI) | Listings are treated as data only. Tools that send anything always require the student's click. Untrusted text is kept apart from instructions in prompts |
| Public demo link could be abused and drain the budget | Passcode, per-session cap, global spending cap |
| No memory between sessions | Profile and tracker saved in SQLite, deletable on request |
| Slow responses would kill the "wow" | Streamed replies, saved job data, parallel tool calls, prompt caching |

---

## 4. Job and company data

| Source | Access | Use |
|---|---|---|
| **JSearch (RapidAPI)** or **SerpApi Google Jobs** | Official APIs, free tiers. Check current limits | Main live listings (Google Jobs already includes JobStreet, LinkedIn and Hiredly postings) |
| Greenhouse / Lever company job boards | Public JSON | Extra, clean data |
| Company websites + a web search API (e.g. Tavily or Brave free tier) | Public | Company dossier and hiring process |
| MYFutureJobs, Hiredly, JobStreet pages | Public, JobStreet's terms restrict automated access | Optional only |
| LinkedIn profiles | **Never** | — |

**Demo safety:** on 15 Dec, store about 300 listings and 20 company dossiers in SQLite. The demo runs from these, with one "Refresh live" call to prove it's real.

---

## 5. Models and budget (RM150 ≈ US$32)

Prices from third-party trackers. Confirm on official pages.

| Job | Model / tool | Cost |
|---|---|---|
| Agent conversation, extraction, matching, CV writing, interview | **GPT-6 Luna** | ≈$0.10 in / $0.50 out per 1M tokens |
| Skill similarity | OpenAI small embedding model | Close to free |
| Voice for the agent and mock interview | **Browser Web Speech API** | Free |
| Optional more natural voice | OpenAI or Gemini text-to-speech, only for the agent's replies | A few cents per demo |
| Fallback if OpenAI fails | DeepSeek V4 Flash (same OpenAI-compatible code) | Similar |

**Cost of one complete student journey** (intake, 60 jobs matched, unlock plan, 3 tailored CVs, 3 application packs, 1 dossier, a 10-question mock interview) ≈ 200k input + 50k output tokens ≈ **US$0.045 (≈20 sen)**.

| Spend | Estimate |
|---|---|
| Development and testing (≈1,000 runs) | ≈US$20–45 worst case, realistically US$10 |
| User testing with 10 students | <US$1 |
| Rehearsals + final + judges' link | <US$2 |
| **Total** | **Well under RM150.** Hard cap in code at US$25, plus a limit in the provider dashboard |

Cost-savers: prompt caching for the fixed system prompt and job data; extract each listing's skills **once** when it's stored, not every run; cheap model throughout. Avoid realtime voice-to-voice models, which are the one thing that would use up the budget.

---

## 6. Architecture

```
Browser: one HTML page
  chat + mic button · checklist progress · job cards · unlock chart
  ATS X-ray view · application review screen · mock interview · agent trace panel
     │  Web Speech API (speech in/out)
     ▼
FastAPI ── agent loop (OpenAI SDK tool calling, max ~15 steps per turn, streamed)
   intake tools:   read_cv(file) [PyMuPDF / Tesseract]   read_linkedin_pdf(file)
                   read_github(user)   update_profile(fields)   checklist_status()
   market tools:   search_jobs(role, loc, km) *    match(profile) *    scam_check(job)
   growth tools:   unlock_plan(profile) *          project_brief(gap, company)
                   review_repo(url)
   apply tools:    build_cv(job_id) → DOCX + PDF   ats_xray(file, job_id)
                   application_pack(job_id)        prepare_submission(job_ids)  → waits for the student
   prep tools:     company_dossier(company)        mock_interview(job_id)
   * blocked until checklist_status() is complete
SQLite: jobs, job_skills, companies, profiles, applications, run_log, spend_log
```

- **No LangChain / LangGraph.** A plain tool-calling loop is short, easy to debug and easy to explain.
- **Unlock engine (deterministic):** for each job, `gap = job skills − student skills`. Jobs with a gap of 1–2 skills are "near". Map gaps to project templates, then use greedy set cover to pick up to 3 projects that unlock the most near jobs. The code computes the numbers; the AI only writes the project brief.
- **DOCX** via `python-docx`; **PDF** via an HTML template rendered by Playwright.

---

## 7. Wow moments for the live demo

1. **The agent interviews the student by voice.** It notices the CV is missing and asks for it, asks about the travel radius, then reads the profile back for confirmation. Judges see that it thinks before it acts.
2. **A photo of a CV** taken on a phone is read correctly.
3. **Unlock chart:** a map of KL/Selangor jobs. Pick a project and watch the count go from 12 to 35 as new jobs light up.
4. **Live re-score:** paste a finished project repo and jobs unlock on screen.
5. **ATS X-ray:** the original stylish CV comes out garbled; the new one is clean with a 92% keyword match.
6. **Mock interview** for the chosen company, by voice, scored live.
7. **Judge-chosen persona:** a judge picks a fictional role and three skills, and the agent runs the journey live (no personal data). Fall back to the prepared persona if time is short.

---

## 8. Gemini's plan, compared

| Gemini plan | Decision |
|---|---|
| Commute radius | Kept |
| SerpApi / JSearch | Kept as the main source |
| "+34% job pool" what-if | Kept, computed in code |
| Bullet improvements + 2–3 blueprints | Expanded into portfolio-grade, company-targeted briefs and a full ATS CV |
| Claude 3.5 Sonnet / Gemini 1.5 Pro | Replaced by GPT-6 Luna (newer and much cheaper) |
| LangGraph / LangChain, Streamlit | Replaced by a plain loop and FastAPI with one HTML page (voice needs browser JS) |
| Missing intake questions, voice, OCR, applying, interview prep, tests, PNC rules | Added |

---

## 9. Testing and validation

- **Intake:** 10 scripted conversations with missing information (no CV, no skills, no radius, vague role). Pass = the agent asks for each missing item and never searches early. Target 10/10.
- **Matching:** 8 synthetic CVs × 40 real listings, matched by hand by 2 teammates. Report precision of the top 10.
- **No made-up claims:** automated check that every CV bullet traces back to the source profile. Target 0 unsupported claims in 30 CVs.
- **ATS readability:** each generated CV is parsed back. All sections and contact fields must be found. Also test a free online ATS checker on a sample and screenshot the result.
- **OCR:** same CV as PDF, photo and screenshot gives ≥90% the same skills.
- **Submission safety:** tests confirm nothing is sent without an approval click, and bulk mode needs explicit confirmation.
- **Unlock engine:** assert-based test on a small hand-built example.
- **Failure handling:** garbled CV, zero results, API timeout (falls back to stored data), budget cap reached, a listing containing instructions to the AI.
- **User test:** 8–10 XMUM students. Usability score (SUS) and quotes, one round of fixes, before/after shown on a slide.

---

## 10. Privacy, safety and ethics
- Synthetic data in every demo and submission material. Real CVs processed for the session and deleted on request (PDPA 2010).
- No LinkedIn scraping. Public listings only, rate-limited.
- The student submits every application. Bulk email only after explicit confirmation of the full list.
- No made-up experience. Every CV line traces to evidence.
- Job listings treated as untrusted data.
- Disclosed tools: GPT-6 Luna, OpenAI embeddings, JSearch/SerpApi, web search API, Tesseract, PyMuPDF, python-docx, Playwright, FastAPI, Web Speech API.

---

## 11. Priorities and timeline (today 30 Nov, submission 16 Dec)

**Must (submission is useless without it):** intake checklist with enforced questions and read-back · CV reading (PDF + photo) · job search + ranked company shortlist · Unlock engine with chart · ATS CV (DOCX + PDF) with ATS X-ray · application pack with student-presses-Submit · voice chat · trace panel · stored demo data · spending cap.
**Should:** company dossier + voice mock interview · repo review + live re-score · scam check · tracker · bulk mode with confirmation.
**Could:** acceptance-process guide per company · university dashboard · natural voice upgrade · Malay/Mandarin.

| Dates | Work | Done when |
|---|---|---|
| 30 Nov – 2 Dec | Email Career Services, send survey. Repo, keys, spending cap. Choose job and web search APIs. Write 8 synthetic personas | APIs respond, survey live |
| 3 – 5 Dec | Intake checklist + gating, CV reading (PDF/OCR), LinkedIn PDF, read-back confirmation. Fetch and store jobs with skills extracted | Intake test passes 10/10 |
| 6 – 8 Dec | Matching, shortlist, Unlock engine + test, agent loop + trace | Full flow works from the command line |
| 9 – 11 Dec | Web page, voice, cards, unlock chart, ATS CV (DOCX/PDF), ATS X-ray, application pack + Submit flow | Every Must item works in the browser |
| 12 – 13 Dec | Dossier + mock interview, repo re-score, scam check, bulk mode. **User testing with students** | Feedback collected |
| 14 – 15 Dec | Fixes, evaluation numbers, slides, Word proposal, backup video, final data snapshot, hosted link with passcode | Materials ready |
| **16 Dec** | **Submit** | — |
| 17 – 20 Dec | Rehearse 5+ times, Q&A drill, **final 20 Dec** | — |

---

## 12. The 10-minute pitch

| Time | Content |
|---|---|
| 0:00–1:15 | Problem: survey numbers, a student quote, Career Services insight |
| 1:15–2:00 | Solution: six stages, and what's new (Unlock, ATS X-ray, company coaching) |
| 2:00–7:00 | **Live demo:** voice intake asks for the missing CV and radius → photo CV → read-back → shortlist → **unlock +23** → repo re-score → ATS X-ray → application pack, student presses Submit → 1 question of the mock interview |
| 7:00–8:15 | Architecture, test results, cost (≈20 sen per student journey) |
| 8:15–9:30 | Impact: Career Services pilot, scales to every Malaysian university, revenue (universities pay per student, free for students) |
| 9:30–10:00 | "Don't just apply. Unlock." |

**Prepared Q&A:** Why not LinkedIn's tools? How do you stop made-up claims? Is the data legal? How accurate is matching? Why doesn't it submit by itself? What if the API is down? What if a listing tries to trick the AI? How do you make money? What about non-tech students?

---

## Open questions
1. Team size, roles, and team leader (must attend the final).
2. Hosting choice for the judges' link (Render/Railway free tier vs. a teammate's server). Tesseract needs a Docker deploy.
3. Which job API to use (JSearch vs. SerpApi) once free-tier limits are checked.
