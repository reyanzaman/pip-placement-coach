"""Builds submission/Pip_Proposal.docx. Run with the project venv: python proposal.py <out.docx>"""
import sys
from docx import Document
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Pt, RGBColor, Cm

INK, ACC, PEN, MUTED = RGBColor(0x14, 0x18, 0x24), RGBColor(0x43, 0x38, 0xCA), RGBColor(0xC2, 0x41, 0x0C), RGBColor(0x4A, 0x51, 0x60)
d = Document()
for s in d.sections:
    s.left_margin = s.right_margin = Cm(2.3); s.top_margin = s.bottom_margin = Cm(2.2)
st = d.styles["Normal"]; st.font.name = "Calibri"; st.font.size = Pt(11); st.font.color.rgb = INK
st.paragraph_format.space_after = Pt(6); st.paragraph_format.line_spacing = 1.15
for name, size, color in [("Title", 30, INK), ("Heading 1", 17, ACC), ("Heading 2", 13, INK)]:
    h = d.styles[name]; h.font.name = "Georgia"; h.font.size = Pt(size); h.font.color.rgb = color; h.font.bold = name != "Title"
    rf = h.element.get_or_add_rPr().get_or_add_rFonts()
    for a in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        rf.attrib.pop(qn(a), None)
    h.paragraph_format.space_before = Pt(14 if name != "Title" else 0); h.paragraph_format.space_after = Pt(6)


def shade(cell, hex_):
    tc = cell._tc.get_or_add_tcPr(); sh = OxmlElement("w:shd"); sh.set(qn("w:val"), "clear"); sh.set(qn("w:fill"), hex_); tc.append(sh)


def p(text, bold_lead=None, color=None, size=None, italic=False, align=None):
    para = d.add_paragraph()
    if bold_lead:
        r = para.add_run(bold_lead); r.bold = True
    r = para.add_run(text); r.italic = italic
    if color: r.font.color.rgb = color
    if size: r.font.size = Pt(size)
    if align: para.alignment = align
    return para


def bullets(items):
    for it in items:
        para = d.add_paragraph(style="List Bullet")
        if isinstance(it, tuple):
            para.add_run(it[0]).bold = True; para.add_run(it[1])
        else:
            para.add_run(it)


def table(rows, widths=None, head=True):
    t = d.add_table(rows=len(rows), cols=len(rows[0])); t.style = "Table Grid"; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, row in enumerate(rows):
        for j, val in enumerate(row):
            c = t.cell(i, j); c.text = ""; r = c.paragraphs[0].add_run(str(val)); r.font.size = Pt(9.5)
            if head and i == 0:
                r.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF); shade(c, "4338CA")
            elif i % 2 == 0:
                shade(c, "EEF1F6")
            if widths: c.width = Cm(widths[j])
    d.add_paragraph()


def placeholder(text):
    p(text, color=PEN, italic=True)


# ---------------------------------------------------------------- cover
for _ in range(6):
    d.add_paragraph()
p("XMUM AI Agent Innovation Competition 2026 · Theme: Education", color=ACC, size=11)
d.add_paragraph("Pip, your Personal Internship Pilot", style="Title")
p("An AI placement coach that finds the internships a student can win today, shows the one project that opens the most "
  "new ones, prepares every application, and coaches them through to the offer. The student presses submit.", size=13, color=MUTED)
for _ in range(8):
    d.add_paragraph()
placeholder("[Team name] · [Member names, programme, year] · [Team leader]")
placeholder("Prototype: [hosted demo link] · passcode [____]")
d.add_page_break()

# ---------------------------------------------------------------- 1
d.add_heading("1. Summary", 1)
p("Every XMUM undergraduate must complete an internship, but finding one is a guessing game. Students apply to listings "
  "they are not qualified for, do not know which skill would make the biggest difference, and send CVs that hiring "
  "software cannot read. Pip is an AI agent that turns a one-minute brief into a full placement plan:")
bullets([("Reads the student's CV, ", "including a phone photo, and shows the evidence for every skill it found."),
         ("Searches live Malaysian listings ", "from Google Jobs within the distance the student can travel."),
         ("Runs the Unlock engine: ", "which single portfolio project would make the student qualified for the most extra roles, counted on real listings."),
         ("Prepares the top applications: ", "a tailored CV that hiring software can read, a cover letter, and a readability check. It never invents a skill."),
         ("Keeps working without being asked: ", "it plans the project and writes an interview cheat sheet while the student reads the results."),
         ("Coaches to the offer: ", "scored mock interviews, then what happens after an offer and the university placement forms.")])
p("The student stays in control. Pip prepares; the student checks the skills before any search runs, and presses submit "
  "on every application themselves.")

# ---------------------------------------------------------------- 2
d.add_heading("2. The problem", 1)
p("Three questions every student asks, which no job board answers:")
bullets(["Which of these listings can I actually get, right now?",
         "What is the one thing I should build next to qualify for more of them?",
         "Will my CV even get through the company's hiring software, and how do I get through their interview?"])
p("Job boards show everything and rank nothing against the student. Generic AI chatbots answer from general knowledge, "
  "not from today's listings near the student, and they readily write skills into a CV that the student does not have.")
placeholder("[Add evidence: student survey results (n = __), a quote from a student, and the XMUM Career Centre interview, "
            "e.g. how many students are still searching close to their internship deadline.]")

# ---------------------------------------------------------------- 3
d.add_heading("3. Meet Aina: what Pip does", 1)
p("Aina is a fictional second-year student. Every number below comes from a real run of the prototype on live listings.")
table([["Step", "What Aina does", "What Pip does"],
       ["Brief", "Drops in a phone photo of her CV and how far she can travel. Leaves the role blank.",
        "Reads the photo with OCR, lists each skill with its evidence, and picks the internship type where she already qualifies most: "
        "“I picked Data analyst: you already qualify for 3 of 19 nearby Data analyst roles.”"],
       ["Check", "Removes one skill Pip got wrong.", "The search tools stay locked in code until this click."],
       ["Match", "Reads one screen.", "Fetches today's listings from Google Jobs, keeps those in her radius, and ranks them by fit, showing what each one is missing."],
       ["Unlock", "Sees one recommended project.", "Counts which project opens the most extra roles: 3 qualified today, 15 after one project."],
       ["Apply", "Reviews three ready applications and sends them herself.",
        "Writes a tailored CV (DOCX and PDF) and a cover letter for each top match, then checks the CV the way hiring software reads it (ATS score 92 to 100)."],
       ["Practise", "Answers mock interview questions.", "Already made an interview cheat sheet before she asked; scores each answer and coaches her."],
       ["Offer", "Asks what happens next.", "Explains the offer letter, the university placement forms and, for international students, the work permit."]],
      widths=[2.2, 5.5, 8.8])

# ---------------------------------------------------------------- 4
d.add_heading("4. What is new", 1)
d.add_heading("The Unlock engine", 2)
p("Pip does not just say “learn SQL”. It counts, on today's real listings near the student, how many more roles each portfolio "
  "project would make them qualified for, and recommends the one that opens the most, with a plan to build it in a few weekends. "
  "This is plain counting in code (a greedy set cover), not an AI guess, so every number can be checked.")
d.add_heading("It never invents", 2)
p("Every line on a generated CV must trace back to evidence from the student's own CV, typed answers or GitHub. A guard in code "
  "removes any line that claims an unproven skill, and cover letters may only mention a missing skill as something the student is learning.")
d.add_heading("The student stays in control", 2)
p("Pip cannot search until the student has confirmed the skills it found, and it can never submit an application. Job listings are "
  "treated as untrusted text, so a listing that contains instructions aimed at the AI cannot change what Pip does.")
d.add_heading("A coach, not a chatbot", 2)
p("Pip does the next useful thing without waiting to be asked: it picks the role when the student is unsure, plans the project and "
  "writes an interview cheat sheet while they read, and reacts when they send their applications. Answers arrive as one designed view "
  "(timelines, checklists, score meters) instead of walls of text, and Pip speaks them in a natural voice.")
d.add_heading("Live data", 2)
p("Listings come from Google Jobs through the JSearch API, which gathers Hiredly, JobStreet, LinkedIn and other Malaysian boards. "
  "When a student starts a search, Pip fetches that day's listings for their role in the background while they check their skills, "
  "so it adds no waiting. If the live service is unavailable, Pip falls back to stored listings and says so on screen.")

# ---------------------------------------------------------------- 5
d.add_heading("5. How it works", 1)
p("Pip is split so that the AI does what it is good at and code does what must be exact:")
table([["Done by code (exact, testable)", "Done by the AI model (language)"],
       ["Reading the CV (PDF, Word, OCR of photos)", "Writing the tailored CV text and cover letters"],
       ["Skill extraction with evidence", "Explaining results in a friendly, spoken summary"],
       ["Commute radius, role matching and ranking", "Choosing tools for open questions"],
       ["The Unlock engine", "Mock interview questions, scoring and coaching"],
       ["The no-invention guard and the ATS readability check", "Project plans and interview cheat sheets"],
       ["The confirmation lock, the spending cap and scam checks", "Building answer views from a fixed set of safe components"]],
      widths=[8.2, 8.2])
p("Stack: Python, FastAPI and a single web page. Model: Gemini 3.8 Flash, with automatic fallback to Gemini 3.5 Flash-Lite and a "
  "backup key when the service is busy. Switching to another provider (OpenAI, DeepSeek, OpenRouter) is one line of configuration. "
  "Voice: Gemini text-to-speech with caching, falling back to the browser's own voice.")

# ---------------------------------------------------------------- 6
d.add_heading("6. How we tested it", 1)
p("All test students are fictional. Results from the live evaluation (tests/eval_live.py) on 2 December 2026:")
table([["Student", "Role", "Qualified today → after 1 project", "Skills invented on CV", "ATS score (lowest)", "Cost (US$)", "Time"],
       ["Aina (two-column PDF CV)", "Data analyst", "3 → 15", "0", "100", "0.018", "24 s"],
       ["Aina (phone photo of CV)", "Software / Backend", "2 → 6", "0", "100", "0.016", "18 s"],
       ["Mei (no CV, typed skills)", "Marketing", "2 → 11", "0", "92", "0.012", "15 s"]],
      widths=[3.6, 2.6, 2.8, 2.0, 1.9, 1.7, 1.4])
bullets([("Browser tests: ", "an automated suite clicks through the real app in Microsoft Edge across six scenarios (sample student, typed skills, "
          "blank role, follow-up questions, mock interview, errors). Every check passes."),
         ("Offline checks: ", "skill extraction, scam rules, radius and role filters, ranking, the Unlock engine, the no-invention guard, "
          "CV rendering and readability, OCR of a photographed CV, the live-refresh cache, and recovery after an AI service failure."),
         ("Safety: ", "in every run the search stayed locked until the student confirmed, every number Pip said aloud matched the real results, "
          "and no cover letter claimed a missing skill.")])
placeholder("[Add: user test with __ XMUM students (usability score, quotes, what we changed).]")

# ---------------------------------------------------------------- 7
d.add_heading("7. Responsible AI and data", 1)
bullets([("No personal data in this project: ", "all demo students are fictional; the sample CV is generated."),
         ("Student data: ", "CVs are processed for the session only (PDPA 2010). LinkedIn is never scraped; students upload their own LinkedIn PDF."),
         ("Public listings only, ", "with automatic scam checks (registration fees, WhatsApp-only contact, unrealistic pay)."),
         ("Untrusted text: ", "listing and web page text is passed to the AI as data, never as instructions."),
         ("Human in control: ", "the student confirms their skills before any search and submits every application."),
         ("Cost control: ", "a hard spending cap per session and in total, enforced in code.")])

# ---------------------------------------------------------------- 8
d.add_heading("8. Impact and scale", 1)
bullets([("Cost: ", "a full search, three applications and a spoken summary cost US$0.012 to 0.018 in AI fees, under 10 sen per student."),
         ("For students: ", "from a CV photo to three ready applications and a placement plan in under a minute of their time."),
         ("For the university: ", "the same engine can show a Career Centre which skills a whole cohort is missing for local internships."),
         ("Scale: ", "works for any Malaysian university and any field the skill list covers: computing, data, design, marketing, finance.")])
placeholder("[Add: XMUM Career Centre pilot in [semester], if agreed.]")

# ---------------------------------------------------------------- 9
d.add_heading("9. What's next", 1)
bullets(["Pilot with the XMUM Career Centre and one cohort of students.",
         "Malay and Mandarin conversations (the model already supports both).",
         "An application tracker with reminders to follow up when a company has not replied.",
         "A cohort skills dashboard for the Career Centre."])

# ---------------------------------------------------------------- 10
d.add_heading("10. Tools and platforms used", 1)
table([["Purpose", "Tool"],
       ["AI model", "Google Gemini 3.8 Flash and Gemini 3.5 Flash-Lite (Google AI Studio)"],
       ["Voice", "Gemini text-to-speech; Web Speech API for voice input and fallback voice"],
       ["Job listings", "JSearch by OpenWebNinja (Google Jobs); Greenhouse public job boards; GitHub public API"],
       ["CV reading and writing", "Tesseract OCR, PyMuPDF, python-docx"],
       ["App", "Python, FastAPI, SQLite, HTML/CSS/JavaScript"],
       ["Testing", "Playwright (browser tests)"],
       ["Development help", "Claude Code (Anthropic) was used as a coding assistant"]],
      widths=[4.2, 12.2])

d.save(sys.argv[1])
print("saved", sys.argv[1])
