import { useMemo, useRef, useState } from "react";
import { CircleHelp, RotateCcw, Video } from "lucide-react";
import { Link } from "wouter";
import { SiteLayout } from "../components/SiteLayout";
import CubeScene from "../components/CubeScene";
import { replayAtTime } from "../cube/replay";
import { useSolveSession } from "../contexts/SolveSessionContext";
import type { ColorName } from "../vision/facelets/types";

const choices = ["?", "R", "R'", "R2", "L", "L'", "L2", "U", "U'", "U2", "D", "D'", "D2", "F", "F'", "F2", "B", "B'", "B2"];
const time = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${(n % 60).toFixed(2).padStart(5, "0")}`;
const stickerColors: Record<ColorName, string> = {
  white: "#ffffff", yellow: "#f3df4f", red: "#ff5555", orange: "#ff9b42", green: "#42d879", blue: "#4b8dff",
};

export default function Report() {
  const { session, updateSession } = useSolveSession();
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);
  const [view, setView] = useState<"cuber" | "orbit">("cuber");
  const ordered = useMemo(() => [...session.bursts].sort((a, b) => a.startSeconds - b.startSeconds), [session.bursts]);
  const timedMoves = useMemo(() => ordered.map(item => ({
    id: item.id, notation: item.move || "?", startSeconds: item.startSeconds, endSeconds: item.endSeconds,
    source: item.source ?? (item.move && item.move !== "?" ? "manual" as const : "unknown" as const),
    reviewed: item.reviewed ?? Boolean(item.move && item.move !== "?"),
  })), [ordered]);
  const replay = useMemo(() => replayAtTime(session.scramble, timedMoves, Math.max(0, now)), [session.scramble, timedMoves, now]);
  const sequence = [session.scramble, ...replay.sequence].filter(Boolean).join(" ");
  const reconstruction = session.reconstruction;
  const overlay = useMemo(() => {
    const nearest = reconstruction?.frames.reduce<NonNullable<typeof reconstruction>["frames"][number] | null>(
      (closest, frame) => !closest || Math.abs(frame.timeSeconds - now) < Math.abs(closest.timeSeconds - now) ? frame : closest, null);
    return nearest && Math.abs(nearest.timeSeconds - now) <= 0.1 ? nearest : null;
  }, [reconstruction, now]);
  const suggestions = reconstruction?.decode.moves ?? [];
  const suggestionsAdded = session.bursts.some(item => item.id.startsWith("model-"));
  const addSuggestions = () => updateSession({ bursts: [...session.bursts, ...suggestions.map((move, index) => ({
    id: `model-${index + 1}`, startSeconds: move.startSeconds, endSeconds: move.endSeconds, activity: 0,
    move: move.notation, source: "model" as const, reviewed: false,
  }))] });

  const updateBurstTime = (id: string, field: "startSeconds" | "endSeconds", value: number) => {
    const seconds = Math.max(0, Math.min(session.durationSeconds, Number.isFinite(value) ? value : 0));
    updateSession({ bursts: session.bursts.map(item => {
      if (item.id !== id) return item;
      if (field === "startSeconds") return { ...item, startSeconds: Math.min(seconds, item.endSeconds) };
      return { ...item, endSeconds: Math.max(seconds, item.startSeconds) };
    }) });
  };

  if (!session.file || !session.videoUrl) return <SiteLayout active="report"><main className="empty-report wrap"><CircleHelp size={28}/><h1>No active scan</h1><p>Upload a clip and run a local sticker scan. Session data is not saved after you leave or reload.</p><Link className="button button-primary" href="/upload">Start a scan</Link></main></SiteLayout>;

  return <SiteLayout active="report"><main className="report-page wrap">
    <div className="report-top"><div><div className="eyebrow">RECONSTRUCTION REPORT / EXPERIMENTAL</div><h1 className="page-title">Inspect the <em>cube.</em></h1><p>{session.file.name} · {session.sampledFrames} sampled frames · local only</p></div><div className="report-top-actions"><Link href="/upload" className="button button-quiet"><RotateCcw size={14}/> New scan</Link></div></div>
    <div className="honesty-banner"><b>Experimental reading:</b> outlines and dots show 3×3 faces and sticker colours the detector found; many frames have none. Suggested moves can be wrong and cover only the start of a solve at best. Check each one against the video.</div>
    <div className="report-grid">
      <section className="report-video"><div className="panel-heading"><Video size={16}/> SOURCE VIDEO <span>{time(now)}</span></div><div className="report-video-frame"><video ref={video} src={session.videoUrl} controls onTimeUpdate={event => setNow(event.currentTarget.currentTime)}/>{reconstruction && overlay && <svg className="sticker-overlay" viewBox={`0 0 ${reconstruction.analysisWidth} ${reconstruction.analysisHeight}`} aria-label="Detected cube faces">
          {overlay.faces.map((face, f) => <g key={f}><polygon points={face.corners.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#c6f36b" strokeWidth={3}/>{face.cells.map((cell, i) => <circle key={i} cx={cell.center.x} cy={cell.center.y} r={7} fill={cell.color ? stickerColors[cell.color] : "none"} stroke="#000" strokeWidth={2}/>)}</g>)}
        </svg>}</div></section>
      <section className="cube-panel"><div className="panel-heading">3D CUBE PREVIEW <span>not reconstructed yet</span></div><CubeScene sequence={sequence} cameraMode={view}/><div className="view-switch"><button className={view === "cuber" ? "selected" : ""} onClick={() => setView("cuber")}>Cuber’s view</button><button className={view === "orbit" ? "selected" : ""} onClick={() => setView("orbit")}>Orbit view</button></div><p className="helper">The cube shows your scramble plus moves you have confirmed. Unconfirmed suggestions are not applied.</p></section>
    </div>
    {reconstruction && <section className="candidate-panel" aria-label="Move suggestions"><div className="candidate-heading"><div><div className="eyebrow">EXPERIMENTAL MODEL OUTPUT</div><h2>Suggested moves <span>{suggestions.length}</span></h2></div><div className="review-key"><CircleHelp size={14}/> {reconstruction.decode.status}</div></div>
      <p className="helper">{reconstruction.decode.reason}{reconstruction.decode.abstainedFromSeconds !== null && ` No moves are claimed after ${time(reconstruction.decode.abstainedFromSeconds)}.`} A face was read in {reconstruction.framesWithFace} of {reconstruction.sampledFrames} frames.</p>
      {suggestions.length > 0 && <><p className="helper">{suggestions.map(move => move.notation).join(" ")}</p><button type="button" className="button button-quiet" disabled={suggestionsAdded} onClick={addSuggestions}>{suggestionsAdded ? "Added for review below" : "Add to review list"}</button></>}
    </section>}
    <section className="candidate-panel"><div className="candidate-heading"><div><div className="eyebrow">CHRONOLOGICAL REVIEW</div><h2>Review list <span>{ordered.length}</span></h2></div><div className="review-key"><CircleHelp size={14}/> Motion intervals are not turns</div></div>
      {ordered.length ? ordered.map((burst, index) => <div className={replay.activeMove?.id === burst.id ? "candidate-row is-active" : "candidate-row"} key={burst.id} aria-current={replay.activeMove?.id === burst.id ? "time" : undefined}>
        <button className="candidate-time" onClick={() => { if (video.current) video.current.currentTime = burst.startSeconds; }}>{String(index + 1).padStart(2, "0")} <b>{time(burst.startSeconds)}</b></button>
        <div className="activity-meter" aria-label={`Image activity ${Math.round(burst.activity * 100)} percent`}><i style={{width:`${Math.max(8, burst.activity * 100)}%`}}/></div><small>activity</small>
        <select aria-label={`Manual move label for candidate ${index + 1}`} value={burst.move || "?"} onChange={event => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,move:event.target.value,source:event.target.value === "?" ? "unknown" : "manual",reviewed:event.target.value !== "?"} : item)})}>{choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}</select>
        <button className="candidate-review" type="button" disabled={!burst.move || burst.move === "?"} aria-pressed={burst.reviewed ?? Boolean(burst.move && burst.move !== "?")} onClick={() => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,reviewed:!(item.reviewed ?? Boolean(item.move && item.move !== "?")),source:item.source ?? "manual"} : item)})}>{(burst.reviewed ?? Boolean(burst.move && burst.move !== "?")) ? "Reviewed" : "Confirm"}</button>
        <div className="candidate-time-edit"><label>Start (s)<input aria-label={`Candidate ${index + 1} start time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.startSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "startSeconds", Number(event.target.value))}/></label><label>End (s)<input aria-label={`Candidate ${index + 1} end time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.endSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "endSeconds", Number(event.target.value))}/></label></div>
      </div>) : <div className="no-candidates">No image-motion intervals were detected in this range.</div>}
    </section><div className="report-disclaimer"><CircleHelp size={15}/> This is not a verified reconstruction. It has not been evaluated on any held-out solve video.</div>
  </main></SiteLayout>;
}
