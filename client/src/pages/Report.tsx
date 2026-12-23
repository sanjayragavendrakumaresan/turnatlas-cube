import { useMemo, useRef, useState } from "react";
import { CircleHelp, RotateCcw, Video } from "lucide-react";
import { Link } from "wouter";
import { SiteLayout } from "../components/SiteLayout";
import CubeScene from "../components/CubeScene";
import { replayAtTime } from "../cube/replay";
import { useSolveSession } from "../contexts/SolveSessionContext";
import type { StickerColorCandidate } from "../vision/stickers";

const choices = ["?", "R", "R'", "R2", "L", "L'", "L2", "U", "U'", "U2", "D", "D'", "D2", "F", "F'", "F2", "B", "B'", "B2"];
const time = (n: number) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${(n % 60).toFixed(2).padStart(5, "0")}`;
const candidateColors: Record<StickerColorCandidate, string> = {
  red: "#ff5555", orange: "#ff9b42", yellow: "#f3df4f", green: "#42d879", blue: "#4b8dff",
};

export default function Report() {
  const { session, updateSession } = useSolveSession();
  const video = useRef<HTMLVideoElement>(null);
  const [now, setNow] = useState(0);
  const [view, setView] = useState<"cuber" | "orbit">("cuber");
  const ordered = useMemo(() => [...session.bursts].sort((a, b) => a.startSeconds - b.startSeconds), [session.bursts]);
  const timedMoves = useMemo(() => ordered.map(item => ({
    id: item.id,
    notation: item.move || "?",
    startSeconds: item.startSeconds,
    endSeconds: item.endSeconds,
    source: item.source ?? (item.move && item.move !== "?" ? "manual" as const : "unknown" as const),
    reviewed: item.reviewed ?? Boolean(item.move && item.move !== "?"),
  })), [ordered]);
  const replay = useMemo(() => replayAtTime(session.scramble, timedMoves, Math.max(0, now)), [session.scramble, timedMoves, now]);
  const moves = timedMoves.filter(item => item.reviewed && item.notation !== "?");
  const sequence = [session.scramble, ...replay.sequence].filter(Boolean).join(" ");
  const stickerFrame = useMemo(() => {
    if (!session.stickerFrames.length) return null;
    return session.stickerFrames.reduce((closest, frame) =>
      Math.abs(frame.timeSeconds - now) < Math.abs(closest.timeSeconds - now) ? frame : closest
    );
  }, [session.stickerFrames, now]);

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
    <div className="report-top"><div><div className="eyebrow">RECONSTRUCTION REPORT / EXPERIMENTAL</div><h1 className="page-title">Inspect the <em>stickers.</em></h1><p>{session.file.name} · {session.sampledFrames} sampled frames · local only</p></div><div className="report-top-actions"><Link href="/upload" className="button button-quiet"><RotateCcw size={14}/> New scan</Link></div></div>
    <div className="honesty-banner"><b>Experimental colour proposals:</b> outlined regions are saturated colour patches that may be stickers. They are not yet confirmed sticker cells, face identities, or move predictions. Scrub the video to inspect how the proposals behave.</div>
    <div className="report-grid">
      <section className="report-video"><div className="panel-heading"><Video size={16}/> SOURCE VIDEO <span>{time(now)}</span></div><div className="report-video-frame"><video ref={video} src={session.videoUrl} controls onTimeUpdate={event => setNow(event.currentTarget.currentTime)}/>{stickerFrame && <svg className="sticker-overlay" viewBox="0 0 320 568" preserveAspectRatio="xMidYMid meet" aria-label="Detected colour region proposals">{stickerFrame.candidates.map((candidate, index) => <g key={index}><rect x={candidate.x * 320} y={candidate.y * 568} width={candidate.width * 320} height={candidate.height * 568} fill="none" stroke={candidateColors[candidate.color]} strokeWidth="2.2" vectorEffect="non-scaling-stroke"/><circle cx={(candidate.x + candidate.width / 2) * 320} cy={(candidate.y + candidate.height / 2) * 568} r="2.5" fill={candidateColors[candidate.color]}/></g>)}</svg>}</div><div className="sticker-summary"><b>{stickerFrame?.candidates.length ?? 0} colour-region proposals</b><span>Nearest sampled frame: {stickerFrame ? time(stickerFrame.timeSeconds) : "not available"}</span><div className="sticker-legend">{Object.entries(candidateColors).map(([name, color]) => <i key={name}><span style={{background:color}}/>{name}</i>)}</div></div><div className="report-timeline"><span>0:00</span><div><i style={{left:`${session.durationSeconds ? now / session.durationSeconds * 100 : 0}%`}}/></div><span>{time(session.durationSeconds)}</span></div></section>
      <section className="cube-panel"><div className="panel-heading">3D CUBE PREVIEW <span>not reconstructed yet</span></div><CubeScene sequence={sequence} cameraMode={view}/><div className="view-switch"><button className={view === "cuber" ? "selected" : ""} onClick={() => setView("cuber")}>Cuber’s view</button><button className={view === "orbit" ? "selected" : ""} onClick={() => setView("orbit")}>Orbit view</button></div><p className="helper">This cube is still the reference model. The colour proposals on the video have not yet been converted into a 3D sticker state.</p></section>
    </div>
    <section className="candidate-panel"><div className="candidate-heading"><div><div className="eyebrow">CHRONOLOGICAL REVIEW</div><h2>Image-motion candidates <span>{ordered.length}</span></h2></div><div className="review-key"><CircleHelp size={14}/> Not classified as moves</div></div>
      {ordered.length ? ordered.map((burst, index) => <div className={replay.activeMove?.id === burst.id ? "candidate-row is-active" : "candidate-row"} key={burst.id} aria-current={replay.activeMove?.id === burst.id ? "time" : undefined}>
        <button className="candidate-time" onClick={() => { if (video.current) video.current.currentTime = burst.startSeconds; }}>{String(index + 1).padStart(2, "0")} <b>{time(burst.startSeconds)}</b></button>
        <div className="activity-meter" aria-label={`Image activity ${Math.round(burst.activity * 100)} percent`}><i style={{width:`${Math.max(8, burst.activity * 100)}%`}}/></div><small>activity</small>
        <select aria-label={`Manual move label for candidate ${index + 1}`} value={burst.move || "?"} onChange={event => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,move:event.target.value,source:event.target.value === "?" ? "unknown" : "manual",reviewed:event.target.value !== "?"} : item)})}>{choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}</select>
        <button className="candidate-review" type="button" disabled={!burst.move || burst.move === "?"} aria-pressed={burst.reviewed ?? Boolean(burst.move && burst.move !== "?")} onClick={() => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,reviewed:!(item.reviewed ?? Boolean(item.move && item.move !== "?")),source:item.source ?? "manual"} : item)})}>{(burst.reviewed ?? Boolean(burst.move && burst.move !== "?")) ? "Reviewed" : "Confirm"}</button>
        <div className="candidate-time-edit"><label>Start (s)<input aria-label={`Candidate ${index + 1} start time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.startSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "startSeconds", Number(event.target.value))}/></label><label>End (s)<input aria-label={`Candidate ${index + 1} end time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.endSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "endSeconds", Number(event.target.value))}/></label></div>
      </div>) : <div className="no-candidates">No image-motion intervals were detected in this range.</div>}
    </section><div className="report-disclaimer"><CircleHelp size={15}/> Colour boxes are heuristic image regions, not trained sticker detections. Occlusion, reflections, skin, and background colours can create misses or false positives.</div>
  </main></SiteLayout>;
}
