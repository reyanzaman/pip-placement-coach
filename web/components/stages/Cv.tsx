"use client";
import { motion, Reorder } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, fileUrl, NotReadyError } from "@/lib/api";
import { spring } from "@/lib/motion";
import { usePip } from "@/lib/store";
import type { RenderResult, Resume, Template } from "@/lib/types";
import { PaperPreview } from "../graphics/PaperPreview";
import { Button } from "../ui/Button";
import { ComingOnline } from "../ui/ComingOnline";
import { Icon } from "../ui/Icon";
import { StageHead } from "../ui/StageHead";

type Field = { k: string; label: string; kind?: "text" | "area" | "list"; wide?: boolean };
type ListKey = "work" | "education" | "projects" | "skills" | "languages" | "certificates";

const SPECS: Record<ListKey, { title: string; head: string; fields: Field[]; blank: Record<string, unknown> }> = {
  work: { title: "Experience", head: "position", blank: { name: "", position: "", startDate: "", endDate: "", highlights: [] },
    fields: [{ k: "position", label: "Role" }, { k: "name", label: "Organisation" }, { k: "startDate", label: "Start (YYYY-MM)" }, { k: "endDate", label: "End (or blank)" }, { k: "highlights", label: "Highlights, one per line", kind: "list", wide: true }] },
  education: { title: "Education", head: "institution", blank: { institution: "", studyType: "", area: "", startDate: "", endDate: "", score: "" },
    fields: [{ k: "institution", label: "Institution", wide: true }, { k: "studyType", label: "Degree" }, { k: "area", label: "Field" }, { k: "startDate", label: "Start" }, { k: "endDate", label: "End" }, { k: "score", label: "Grade / CGPA" }] },
  projects: { title: "Projects", head: "name", blank: { name: "", description: "", url: "", highlights: [], keywords: [] },
    fields: [{ k: "name", label: "Name" }, { k: "url", label: "Link" }, { k: "description", label: "Description", kind: "area", wide: true }, { k: "highlights", label: "Highlights, one per line", kind: "list", wide: true }, { k: "keywords", label: "Keywords, one per line", kind: "list", wide: true }] },
  skills: { title: "Skills", head: "name", blank: { name: "", keywords: [] },
    fields: [{ k: "name", label: "Group (e.g. Data)" }, { k: "keywords", label: "Skills, one per line", kind: "list", wide: true }] },
  languages: { title: "Languages", head: "language", blank: { language: "", fluency: "" }, fields: [{ k: "language", label: "Language" }, { k: "fluency", label: "Fluency" }] },
  certificates: { title: "Certificates", head: "name", blank: { name: "", issuer: "", date: "", url: "" },
    fields: [{ k: "name", label: "Name" }, { k: "issuer", label: "Issuer" }, { k: "date", label: "Date" }, { k: "url", label: "Link" }] },
};
const TEMPLATES: Template[] = ["classic", "modern", "compact", "elegant"];
const FONTS = ["Inter", "Georgia", "Roboto", "Source Serif"];
const SECTION_NAMES: Record<string, string> = { summary: "Summary", work: "Experience", projects: "Projects", education: "Education", skills: "Skills", languages: "Languages", certificates: "Certificates" };

function Input({ f, value, onChange, id }: { f: Field; value: unknown; onChange: (v: unknown) => void; id: string }) {
  if (f.kind === "list") return <textarea id={id} className="textarea" style={{ minHeight: 88 }} value={((value as string[]) ?? []).join("\n")} onChange={(e) => onChange(e.target.value.split("\n"))} />;
  if (f.kind === "area") return <textarea id={id} className="textarea" style={{ minHeight: 72 }} value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
  return <input id={id} className="input" value={String(value ?? "")} onChange={(e) => onChange(e.target.value)} />;
}

function ListEditor({ k, items, onChange }: { k: ListKey; items: Record<string, unknown>[]; onChange: (v: Record<string, unknown>[]) => void }) {
  const spec = SPECS[k];
  const move = (i: number, d: number) => { const n = [...items]; const [x] = n.splice(i, 1); n.splice(i + d, 0, x); onChange(n); };
  return (
    <details className="sec" open={k === "work" || k === "projects"}>
      <summary>{spec.title} <span className="tiny" style={{ marginLeft: 8, marginRight: "auto" }}>{items.length}</span></summary>
      <div className="stack">
        {items.map((it, i) => (
          <motion.div key={i} className="item" layout transition={spring}>
            <div className="item-head">
              <b>{String(it[spec.head] || `New ${spec.title.toLowerCase().replace(/s$/, "")}`)}</b>
              <Button size="sm" icon variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={16} /></Button>
              <Button size="sm" icon variant="ghost" aria-label="Move down" disabled={i === items.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={16} /></Button>
              <Button size="sm" icon variant="ghost" aria-label="Remove" onClick={() => onChange(items.filter((_, j) => j !== i))}><Icon name="trash" size={16} /></Button>
            </div>
            <div className="grid-2" style={{ gap: 8 }}>
              {spec.fields.map((f) => (
                <div className="field" key={f.k} style={f.wide ? { gridColumn: "1 / -1" } : undefined}>
                  <label htmlFor={`${k}-${i}-${f.k}`} style={{ fontWeight: 500 }}>{f.label}</label>
                  <Input id={`${k}-${i}-${f.k}`} f={f} value={it[f.k]} onChange={(v) => onChange(items.map((x, j) => j === i ? { ...x, [f.k]: v } : x))} />
                </div>
              ))}
            </div>
          </motion.div>
        ))}
        <Button size="sm" onClick={() => onChange([...items, { ...spec.blank }])}><Icon name="plus" size={16} />Add {spec.title.toLowerCase().replace(/s$/, "")}</Button>
      </div>
    </details>
  );
}

const clean = (r: Resume): Resume => {
  const trimList = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Array.isArray(v) ? v.map(String).map((s) => s.trim()).filter(Boolean) : v]));
  const out = { ...r } as unknown as Record<string, unknown>;
  for (const k of Object.keys(SPECS)) out[k] = ((r as unknown as Record<string, Record<string, unknown>[]>)[k] ?? []).map(trimList);
  return out as unknown as Resume;
};

export function CvBuilder() {
  const { state, act, notReady } = usePip();
  const [cv, setCv] = useState<Resume | null>(state?.resume ?? null);
  const [missing, setMissing] = useState(false);
  const [ver, setVer] = useState(0);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved">("idle");
  const [files, setFiles] = useState<RenderResult | null>(null);
  const [tailorJob, setTailorJob] = useState(state?.resume?.meta?.job_id ?? "");
  const [busy, setBusy] = useState("");
  const dirty = useRef(false);
  const [html, setHtml] = useState("");
  // The preview route needs X-Passcode, so fetch it and show it via srcdoc (sandboxed, no scripts).
  useEffect(() => {
    if (!cv) return;
    let live = true;
    api.previewHtml().then((h) => { if (live) setHtml(h); }).catch(() => {});
    return () => { live = false; };
  }, [ver, !!cv]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    try { setCv(await api.resume()); setMissing(false); setVer((v) => v + 1); }
    catch (e) { if (e instanceof NotReadyError) setMissing(true); }
  }, []);
  useEffect(() => { if (!cv) void load(); }, [cv, load]);

  // Debounced save → preview refresh.
  useEffect(() => {
    if (!cv || !dirty.current) return;
    setSaving("saving");
    const t = setTimeout(async () => {
      const r = await act(() => api.saveResume(clean(cv)), { quiet: true });
      dirty.current = false;
      setSaving(r === undefined ? "idle" : "saved");
      setVer((v) => v + 1);
    }, 800);
    return () => clearTimeout(t);
  }, [cv, act]);

  const edit = (fn: (r: Resume) => Resume) => { dirty.current = true; setCv((r) => (r ? fn(r) : r)); };
  const meta = cv?.meta;
  const setMeta = (m: Partial<Resume["meta"]>) => edit((r) => ({ ...r, meta: { ...r.meta, ...m } }));
  const jobs = (state?.jobs ?? []).filter((j) => state?.selected.includes(j.id));

  if (missing || notReady.has("/api/v2/resume")) {
    return (
      <div className="stack-lg">
        <StageHead eyebrow="Step 6 · CV" title="Your CV, made to be read" art={<div style={{ display: "grid", placeItems: "center", height: "100%" }}><PaperPreview template="modern" width={110} /></div>} />
        <ComingOnline what="The CV builder"><Button onClick={load}>Try again</Button></ComingOnline>
      </div>
    );
  }
  if (!cv || !meta) return <div className="soon" role="status"><span className="spin" />Loading your CV…</div>;

  const tailor = async () => {
    if (!tailorJob) return;
    setBusy("tailor");
    const r = await act(() => api.tailor(tailorJob));
    setBusy("");
    if (r !== undefined) await load();
  };
  const render = async () => {
    setBusy("render");
    const r = await act(() => api.render());
    setBusy("");
    if (r) setFiles(r);
  };
  const exportJson = async () => {
    const b = await act(() => api.jsonResume());
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b); a.download = "resume.json"; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const ats = files?.ats != null ? (typeof files.ats === "number" ? files.ats : files.ats.score) : meta.ats;
  const sections = meta.sections?.length ? meta.sections : ["summary", "work", "projects", "education", "skills"];

  return (
    <div className="stack-lg">
      <StageHead eyebrow="Step 6 · CV" title="Your CV, made to be read"
        lead="ATS-safe by design. Edit on the left, see the real PDF layout on the right. Pip never adds a skill you can't back up."
        art={<div style={{ display: "grid", placeItems: "center", height: "100%" }}><PaperPreview template={meta.template} accent={meta.accent} width={110} /></div>} />
      <div className="cv-grid">
        <div className="stack">
          <section className="card stack" aria-labelledby="design-h">
            <h2 id="design-h" className="card-title">Design</h2>
            <div className="tpl-grid" role="group" aria-label="Template">
              {TEMPLATES.map((t) => (
                <motion.button type="button" key={t} className="tpl" aria-pressed={meta.template === t} onClick={() => setMeta({ template: t })} whileTap={{ scale: 0.97 }}>
                  <PaperPreview template={t} accent={meta.accent} width="100%" />{t}
                </motion.button>
              ))}
            </div>
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="field"><label htmlFor="acc">Accent colour</label>
                <div className="row tight"><input id="acc" type="color" value={meta.accent} onChange={(e) => setMeta({ accent: e.target.value })} style={{ width: 44, height: 44, border: 0, background: "none", padding: 0, cursor: "pointer" }} /><span className="small num">{meta.accent}</span></div></div>
              <div className="field"><label htmlFor="font">Font</label>
                <select id="font" className="select" value={meta.font} onChange={(e) => setMeta({ font: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</select></div>
              <div className="field"><label htmlFor="size">Text size: <span className="num">{meta.size} pt</span></label>
                <input id="size" type="range" min={9} max={12} step={0.5} value={meta.size} onChange={(e) => setMeta({ size: +e.target.value })} /></div>
              <div className="field"><label htmlFor="spc">Spacing: <span className="num">{meta.spacing.toFixed(2)}×</span></label>
                <input id="spc" type="range" min={0.8} max={1.4} step={0.05} value={meta.spacing} onChange={(e) => setMeta({ spacing: +e.target.value })} /></div>
            </div>
            <div className="field">
              <span className="label">Section order <span className="opt">drag, or use the arrows</span></span>
              <Reorder.Group axis="y" values={sections} onReorder={(s) => setMeta({ sections: s })} className="stack" style={{ gap: 6, listStyle: "none", margin: 0, padding: 0 }}>
                {sections.map((s, i) => (
                  <Reorder.Item key={s} value={s} className="item" style={{ gridTemplateColumns: "1fr", cursor: "grab", padding: "4px 4px 4px 12px" }}>
                    <div className="item-head">
                      <b style={{ fontWeight: 550 }}>⋮⋮ {SECTION_NAMES[s] ?? s}</b>
                      <Button size="sm" icon variant="ghost" aria-label={`Move ${s} up`} disabled={i === 0} onClick={() => { const n = [...sections]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setMeta({ sections: n }); }}><Icon name="up" size={16} /></Button>
                      <Button size="sm" icon variant="ghost" aria-label={`Move ${s} down`} disabled={i === sections.length - 1} onClick={() => { const n = [...sections]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setMeta({ sections: n }); }}><Icon name="down" size={16} /></Button>
                    </div>
                  </Reorder.Item>
                ))}
              </Reorder.Group>
            </div>
          </section>

          <section className="card stack" aria-labelledby="basics-h">
            <h2 id="basics-h" className="card-title">Basics</h2>
            <div className="grid-2" style={{ gap: 12 }}>
              {(["name", "label", "email", "phone", "url"] as const).map((k) => (
                <div className="field" key={k}><label htmlFor={`b-${k}`}>{{ name: "Full name", label: "Headline", email: "Email", phone: "Phone", url: "Website" }[k]}</label>
                  <input id={`b-${k}`} className="input" value={cv.basics[k] ?? ""} onChange={(e) => edit((r) => ({ ...r, basics: { ...r.basics, [k]: e.target.value } }))} /></div>
              ))}
              <div className="field"><label htmlFor="b-city">City</label>
                <input id="b-city" className="input" value={cv.basics.location?.city ?? ""} onChange={(e) => edit((r) => ({ ...r, basics: { ...r.basics, location: { ...r.basics.location, city: e.target.value } } }))} /></div>
              <div className="field" style={{ gridColumn: "1 / -1" }}><label htmlFor="b-sum">Summary</label>
                <textarea id="b-sum" className="textarea" value={cv.basics.summary ?? ""} onChange={(e) => edit((r) => ({ ...r, basics: { ...r.basics, summary: e.target.value } }))} /></div>
            </div>
            {(Object.keys(SPECS) as ListKey[]).map((k) => (
              <ListEditor key={k} k={k} items={((cv as unknown as Record<string, Record<string, unknown>[]>)[k]) ?? []} onChange={(v) => edit((r) => ({ ...r, [k]: v }))} />
            ))}
          </section>
        </div>

        <div className="preview stack">
          <div className="row spread">
            <span className="small" aria-live="polite">{saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : " "}</span>
            {ats != null && <span className="pill have num">ATS score {ats}</span>}
          </div>
          <iframe className="frame" srcDoc={html} sandbox="" title="CV preview" style={{ aspectRatio: "1 / 1.414", height: "auto", minHeight: 480, opacity: html ? 1 : 0.4, transition: "opacity .2s" }} />
          <section className="card stack" aria-labelledby="out-h">
            <h2 id="out-h" className="card-title">Tailor and export</h2>
            {jobs.length > 0 && (
              <div className="row tight">
                <select className="select" style={{ flex: 1, minWidth: 180 }} aria-label="Tailor to job" value={tailorJob} onChange={(e) => setTailorJob(e.target.value)}>
                  <option value="">Tailor to a job…</option>{jobs.map((j) => <option key={j.id} value={j.id}>{j.title} · {j.company}</option>)}
                </select>
                <Button onClick={tailor} disabled={!tailorJob || !!busy}>{busy === "tailor" ? <span className="spin" aria-hidden /> : <Icon name="sparkle" />}Tailor</Button>
              </div>
            )}
            <div className="row">
              <Button variant="primary" onClick={render} disabled={!!busy}>{busy === "render" ? <span className="spin" aria-hidden /> : <Icon name="download" />}Make PDF + Word</Button>
              {files?.pdf && <a className="btn" href={fileUrl(files.pdf)} download><Icon name="file" />PDF</a>}
              {files?.docx && <a className="btn" href={fileUrl(files.docx)} download><Icon name="file" />DOCX</a>}
            </div>
            <hr className="divider" style={{ margin: 0 }} />
            <div className="row"><Button onClick={exportJson}><Icon name="download" />Export JSON Resume</Button>
              <a href="https://rxresu.me" target="_blank" rel="noreferrer" className="small">Open Reactive Resume <Icon name="ext" size={12} className="inline" /></a></div>
            <p className="tiny">Want more designs? In Reactive Resume (free, open source) choose Import → JSON Resume and pick the file you exported.</p>
          </section>
        </div>
      </div>
    </div>
  );
}
