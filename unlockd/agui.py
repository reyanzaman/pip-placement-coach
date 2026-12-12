"""AG-UI endpoint for CopilotKit: the "Ask Pip" chat, mock interviews and Q&A.

Pip's existing tool loop (agent.turn) runs unchanged. Its steps stream as AG-UI step events, its reply as text,
and every view it designs (render_ui / interview_turn) goes out as an A2UI v0.9 surface: a tool result carrying
{"a2ui_operations": [...]}, which CopilotKit's A2UI middleware renders. Clicks come back as a user message
"A2UI user action:\n{json}" and are turned into the plain sentence the student meant.
"""
import asyncio
import json
import os
import re
import uuid

from ag_ui.core import (EventType, RunAgentInput, RunErrorEvent, RunFinishedEvent, RunStartedEvent, StepFinishedEvent,
                        StepStartedEvent, TextMessageContentEvent, TextMessageEndEvent, TextMessageStartEvent,
                        ToolCallArgsEvent, ToolCallEndEvent, ToolCallResultEvent, ToolCallStartEvent)
from ag_ui.encoder import EventEncoder
from fastapi import APIRouter, Header, Request
from fastapi.responses import StreamingResponse

from . import agent

router = APIRouter()
CATALOG = os.getenv("A2UI_CATALOG_ID", "https://a2ui.org/specification/v0_9/basic_catalog.json")


def _context(S: dict) -> str:
    """What Pip v2 knows, so the chat can answer about the user's own jobs, gaps and plan."""
    v = S.get("v2") or {}
    jobs = {j["id"]: j for j in v.get("jobs", [])}
    ids = list(dict.fromkeys([*v.get("selected", []), *v.get("plan", {})]))
    sel = [f"{jobs[i]['title']} at {jobs[i]['company']} (job_id {i}, chance now {jobs[i]['chance']}%)" for i in ids if i in jobs]
    a = v.get("analysis") or {}
    gaps = a.get("gap_skills", [])
    return (f"[CONTEXT, not from the student] Journey stage: {v.get('stage')}. Selected jobs: {'; '.join(sel) or 'none yet'}. "
            f"Gap skills: {', '.join(gaps) or 'none'}. Plan: {json.dumps(v.get('plan', {}))}. "
            f"Projects: {', '.join(p['title'] + ' (' + p['status'] + ')' for p in v.get('projects', [])) or 'none'}. "
            "For a mock interview use the job_id given here; the student names jobs by title and company. Never show a "
            "job_id to the student. For questions about a skill, teach briefly and offer a quick check.")


def _action_text(content: str) -> str:
    """A2UI click -> what the student meant, in words."""
    try:
        act = json.loads(content.split("\n", 1)[1])
    except (IndexError, ValueError):
        return content
    ctx = act.get("context") or {}
    if act.get("name") == "answer":
        return str(ctx.get("answer") or "").strip() or "(no answer)"
    return str(ctx.get("text") or act.get("name") or "")


def _ops(card: dict, sid: str) -> list[dict]:
    """One Pip 'gen' card -> A2UI v0.9 operations (basic catalog components only)."""
    comps, root = [], []

    def add(c: dict) -> str:
        if c.get("component") == "Text":  # A2UI Text is plain: drop markdown emphasis the model sometimes adds
            c["text"] = re.sub(r"(\*\*|__|`)", "", c["text"])
        c.setdefault("id", f"c{len(comps)}")
        comps.append(c)
        return c["id"]

    root.append(add({"component": "Text", "text": card.get("title", ""), "variant": "h3"}))
    data = {}
    for b in card.get("blocks", []):
        k = b["kind"]
        if k in ("steps", "checklist"):
            for n, it in enumerate(b["items"], 1):
                kids = [add({"component": "Text", "text": (f"{n}. " if k == "steps" else "") + it["title"], "variant": "h5"})]
                if it.get("detail"):
                    kids.append(add({"component": "Text", "text": it["detail"]}))
                if k == "checklist":
                    root.append(add({"component": "CheckBox", "label": it["title"], "value": {"path": f"/check/{n}"}}))
                    data.setdefault("check", {})[str(n)] = False
                else:
                    root.append(add({"component": "Card", "child": add({"component": "Column", "children": kids})}))
        elif k == "table":
            root.append(add({"component": "Text", "text": " · ".join(b["columns"]), "variant": "h5"}))
            for r in b["rows"]:
                root.append(add({"component": "Text", "text": " · ".join(r)}))
        elif k == "meter":
            filled = round(10 * b["value"] / (b["max"] or 1))
            root.append(add({"component": "Text", "text": f"{b['label']}: {b['value']:g} / {b['max']:g}  " + "●" * filled + "○" * (10 - filled), "variant": "h5"}))
        elif k == "callout":
            root.append(add({"component": "Card", "child": add({"component": "Text", "text": b["text"]})}))
        elif k == "question":
            q = add({"component": "Text", "text": b["text"], "variant": "h4"})
            h = add({"component": "Text", "text": b.get("hint") or "", "variant": "caption"})
            f = add({"component": "TextField", "label": "Your answer", "value": {"path": "/answer"}, "variant": "longText"})
            lab = add({"component": "Text", "text": "Send answer"})
            btn = add({"component": "Button", "child": lab, "variant": "primary",
                       "action": {"event": {"name": "answer", "context": {"answer": {"path": "/answer"}}}}})
            root.append(add({"component": "Column", "children": [q, h, f, btn]}))
            data["answer"] = ""
        elif k == "choices":
            btns = []
            for o in b["options"]:
                lab = add({"component": "Text", "text": o})
                btns.append(add({"component": "Button", "child": lab, "action": {"event": {"name": "choose", "context": {"text": o}}}}))
            root.append(add({"component": "Row", "children": btns}))  # A2UI v0.9 Row has no wrap key; the renderer rejects unknown keys
    comps.insert(0, {"id": "root", "component": "Column", "children": root})
    ops = [{"version": "v0.9", "createSurface": {"surfaceId": sid, "catalogId": CATALOG}},
           {"version": "v0.9", "updateComponents": {"surfaceId": sid, "components": comps}}]
    if data:
        ops.append({"version": "v0.9", "updateDataModel": {"surfaceId": sid, "path": "/", "value": data}})
    return ops


@router.post("/agui")
async def agui(inp: RunAgentInput, request: Request, x_passcode: str | None = Header(None),
               x_pip_session: str | None = Header(None)):
    enc = EventEncoder(accept=request.headers.get("accept"))
    fp = getattr(inp, "forwardedProps", None) or getattr(inp, "forwarded_props", None) or {}
    fp = fp if isinstance(fp, dict) else {}
    st = inp.state if isinstance(inp.state, dict) else {}
    sid = x_pip_session or fp.get("sid") or st.get("sid") or ""

    async def gen():
        yield enc.encode(RunStartedEvent(type=EventType.RUN_STARTED, thread_id=inp.thread_id, run_id=inp.run_id))
        try:
            from .server import _session
            S = _session(sid, x_passcode)
        except Exception as e:
            yield enc.encode(RunErrorEvent(type=EventType.RUN_ERROR, message=f"Pip session not found ({getattr(e, 'detail', e)}). Reload the page."))
            return
        last = next((m for m in reversed(inp.messages) if m.role == "user"), None)
        text = last.content if last and isinstance(last.content, str) else ""
        if text.startswith("A2UI user action:"):
            text = _action_text(text)
        if not text.strip():
            yield enc.encode(RunFinishedEvent(type=EventType.RUN_FINISHED, thread_id=inp.thread_id, run_id=inp.run_id))
            return
        S["messages"].append({"role": "system", "content": _context(S)})
        task = asyncio.get_running_loop().run_in_executor(None, lambda: agent.turn(S, text[:4000]))
        seen = {}
        while True:  # stream Pip's tool steps while the turn runs
            for i, e in enumerate(list(S["live"])):
                if i not in seen:
                    seen[i] = "running"
                    yield enc.encode(StepStartedEvent(type=EventType.STEP_STARTED, step_name=e["label"]))
                if e["state"] != "running" and seen[i] == "running":
                    seen[i] = e["state"]
                    yield enc.encode(StepFinishedEvent(type=EventType.STEP_FINISHED, step_name=e["label"]))
            if task.done():
                break
            await asyncio.sleep(0.3)
        try:
            out = task.result()
        except Exception as e:
            yield enc.encode(RunErrorEvent(type=EventType.RUN_ERROR, message=f"The AI service didn't answer ({type(e).__name__}). Try again."))
            return
        for c in out["cards"]:
            if c["type"] != "gen":
                continue
            tc, sid2 = str(uuid.uuid4()), "pip-" + uuid.uuid4().hex[:8]
            yield enc.encode(ToolCallStartEvent(type=EventType.TOOL_CALL_START, tool_call_id=tc, tool_call_name="render_a2ui"))
            yield enc.encode(ToolCallArgsEvent(type=EventType.TOOL_CALL_ARGS, tool_call_id=tc, delta="{}"))
            yield enc.encode(ToolCallEndEvent(type=EventType.TOOL_CALL_END, tool_call_id=tc))
            yield enc.encode(ToolCallResultEvent(type=EventType.TOOL_CALL_RESULT, message_id=str(uuid.uuid4()), tool_call_id=tc,
                                                 role="tool", content=json.dumps({"a2ui_operations": _ops(c, sid2)})))
        if out["reply"]:
            mid = str(uuid.uuid4())
            yield enc.encode(TextMessageStartEvent(type=EventType.TEXT_MESSAGE_START, message_id=mid, role="assistant"))
            yield enc.encode(TextMessageContentEvent(type=EventType.TEXT_MESSAGE_CONTENT, message_id=mid, delta=out["reply"]))
            yield enc.encode(TextMessageEndEvent(type=EventType.TEXT_MESSAGE_END, message_id=mid))
        yield enc.encode(RunFinishedEvent(type=EventType.RUN_FINISHED, thread_id=inp.thread_id, run_id=inp.run_id))

    return StreamingResponse(gen(), media_type=enc.get_content_type())
