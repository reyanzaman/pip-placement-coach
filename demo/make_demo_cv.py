"""Make a FICTIONAL demo CV (no real person, per the competition's PNC rule) in a 'designer' two-column layout,
plus a phone-photo version. Run: .venv\\Scripts\\python demo\\make_demo_cv.py"""
from pathlib import Path

import pymupdf

HERE = Path(__file__).parent
LEFT = """CONTACT
aina.rahman.demo@example.com
+60 12-000 0000
Sepang, Selangor

SKILLS
Python
SQL
Flask
HTML / CSS
Git
Excel

LANGUAGES
English, Bahasa Malaysia, Mandarin (basic)"""

RIGHT = """AINA RAHMAN  (fictional demo persona)
Software Engineering student, Year 2

EDUCATION
BSc (Hons) Software Engineering, Xiamen University Malaysia, 2024 - 2028
CGPA 3.52. Coursework: Databases, Web Development, Data Structures

PROJECTS
Campus Shuttle Tracker - Flask web app showing live shuttle times for students,
built with Python, Flask and SQLite, used by a class of 40 students
Library Seat Finder - HTML/CSS/JavaScript page that shows free study seats

EXPERIENCE
Part-time Tutor, Bright Minds Tuition Centre, 2025
Taught Year 9 maths and basic Excel to 12 students each week

ACTIVITIES
Member, XMUM Computing Society. Volunteer, campus open day 2025"""

doc = pymupdf.open()
page = doc.new_page()
page.draw_rect(pymupdf.Rect(0, 0, 200, 842), color=None, fill=(0.17, 0.2, 0.36))
for i, y in enumerate((60, 260, 430)):  # decorative 'icons' that ATS software can't read
    page.draw_circle((40, y), 9, color=None, fill=(0.98, 0.75, 0.2))
page.insert_textbox(pymupdf.Rect(58, 50, 198, 820), LEFT.replace("aina.rahman.demo@", "aina.demo@"), fontsize=9,
                    color=(1, 1, 1), lineheight=1.5)
page.insert_textbox(pymupdf.Rect(220, 50, 570, 820), RIGHT, fontsize=10.5, lineheight=1.45)
pdf = HERE / "aina_demo_cv_two_column.pdf"
doc.save(pdf)
page.get_pixmap(dpi=130).save(HERE / "aina_demo_cv_photo.png")
print("wrote", pdf.name, "and aina_demo_cv_photo.png")
