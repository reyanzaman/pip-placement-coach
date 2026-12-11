import type { ReactNode } from "react";

export function StageHead({ eyebrow, title, lead, art }: { eyebrow: string; title: ReactNode; lead?: ReactNode; art?: ReactNode }) {
  return (
    <header className="stage-head">
      <div className="stack" style={{ gap: 12 }}>
        <span className="eyebrow">{eyebrow}</span>
        <h1 className="display">{title}</h1>
        {lead && <p className="lead" style={{ maxWidth: 620 }}>{lead}</p>}
      </div>
      {art && <div className="art" aria-hidden>{art}</div>}
    </header>
  );
}
