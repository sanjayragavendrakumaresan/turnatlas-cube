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
    id: item.id, notation: item.move || "?", startSeconds: item.startSeconds, endSeconds: item.endSeconds,
    source: item.source ?? (item.move && item.move !== "?" ? "manual" as const : "unknown" as const),
    reviewed: item.reviewed ?? Boolean(item.move && item.move !== "?"),
  })), [ordered]);
  const replay = useMemo(() => replayAtTime(session.scramble, timedMoves, Math.max(0, now)), [session.scramble, timedMoves, now]);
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
    <div className="report-top"><div><div className="eyebrow">RECONSTRUCTION REPORT / EXPERIMENTAL</div><h1 className="page-title">Inspect the <em>cube.</em></h1><p>{session.file.name} · {session.sampledFrames} sampled frames · local only</p></div><div className="report-top-actions"><Link href="/upload" className="button button-quiet"><RotateCcw size={14}/> New scan</Link></div></div>
    <div className="honesty-banner"><b>Experimental cube localisation:</b> the outlined region groups nearby colour patches into a provisional cube area. It is not yet a detected face grid or a move prediction. Hands and occlusion can still confuse this stage.</div>
    <div className="report-grid">
      <section className="report-video"><div className="panel-heading"><Video size={16}/> SOURCE VIDEO <span>{time(now)}</span></div><div className="report-video-frame"><video ref={video} src={session.videoUrl} controls onTimeUpdate={event => setNow(event.currentTarget.currentTime)}/>{stickerFrame && <svg className="sticker-overlay" viewBox="0 0 480 853" preserveAspectRatio="xMidYMid meet" aria-label="Provisional cube region and colour patches">
        {stickerFrame.cubeRegion && <g><rect x={stickerFrame.cubeRegion.x * 480} y={stickerFrame.cubeRegion.y * 853} width={stickerFrame.cubeRegion.width * 480} height={stickerFrame.cubeRegion.height * 853} fill="rgba(190,255,90,0.08)" stroke="#c5ff70" strokeWidth="3" vectorEffect="non-scaling-stroke"/><text x={stickerFrame.cubeRegion.x * 480 + 5} y={Math.max(14, stickerFrame.cubeRegion.y * 853 - 7)} fill="#c5ff70" fontSize="12">cube candidate · {Math.round(stickerFrame.cubeRegion.confidence * 100)}%</text></g>}
        {stickerFrame.candidates.map((candidate, index) => <g key={index} opacity={stickerFrame.cubeRegion?.candidateIndices.includes(index) ? 1 : 0.16}><rect x={candidate.x * 480} y={candidate.y * 853} width={candidate.width * 480} height={candidate.height * 853} fill="none" stroke={candidateColors[candidate.color]} strokeWidth="2" vectorEffect="non-scaling-stroke"/></g>)}
      </svg>}</div><div className="sticker-summary"><b>{stickerFrame?.cubeRegion ? "Cube candidate region found" : "No confident cube region in this sample"}</b><span>{stickerFrame ? `${stickerFrame.candidates.length} colour patches detected · ${stickerFrame.cubeRegion?.candidateIndices.length ?? 0} grouped · frame ${time(stickerFrame.timeSeconds)}` : "No colour sample available"}</span><div className="sticker-legend">{Object.entries(candidateColors).map(([name, color]) => <i key={name}><span style={{background:color}}/>{name}</i>)}</div></div><div className="report-timeline"><span>0:00</span><div><i style={{left:`${session.durationSeconds ? now / session.durationSeconds * 100 : 0}%`}}/></div><span>{time(session.durationSeconds)}</span></div></section>
      <section className="cube-panel"><div className="panel-heading">3D CUBE PREVIEW <span>not reconstructed yet</span></div><CubeScene sequence={sequence} cameraMode={view}/><div className="view-switch"><button className={view === "cuber" ? "selected" : ""} onClick={() => setView("cuber")}>Cuber’s view</button><button className={view === "orbit" ? "selected" : ""} onClick={() => setView("orbit")}>Orbit view</button></div><p className="helper">The region box is a localisation proposal only. No face colours or turns have been inferred yet.</p></section>
    </div>
    <section className="candidate-panel"><div className="candidate-heading"><div><div className="eyebrow">CHRONOLOGICAL REVIEW</div><h2>Image-motion candidates <span>{ordered.length}</span></h2></div><div className="review-key"><CircleHelp size={14}/> Not classified as moves</div></div>
      {ordered.length ? ordered.map((burst, index) => <div className={replay.activeMove?.id === burst.id ? "candidate-row is-active" : "candidate-row"} key={burst.id} aria-current={replay.activeMove?.id === burst.id ? "time" : undefined}>
        <button className="candidate-time" onClick={() => { if (video.current) video.current.currentTime = burst.startSeconds; }}>{String(index + 1).padStart(2, "0")} <b>{time(burst.startSeconds)}</b></button>
        <div className="activity-meter" aria-label={`Image activity ${Math.round(burst.activity * 100)} percent`}><i style={{width:`${Math.max(8, burst.activity * 100)}%`}}/></div><small>activity</small>
        <select aria-label={`Manual move label for candidate ${index + 1}`} value={burst.move || "?"} onChange={event => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,move:event.target.value,source:event.target.value === "?" ? "unknown" : "manual",reviewed:event.target.value !== "?"} : item)})}>{choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}</select>
        <button className="candidate-review" type="button" disabled={!burst.move || burst.move === "?"} aria-pressed={burst.reviewed ?? Boolean(burst.move && burst.move !== "?")} onClick={() => updateSession({bursts:session.bursts.map(item => item.id === burst.id ? {...item,reviewed:!(item.reviewed ?? Boolean(item.move && item.move !== "?")),source:item.source ?? "manual"} : item)})}>{(burst.reviewed ?? Boolean(burst.move && burst.move !== "?")) ? "Reviewed" : "Confirm"}</button>
        <div className="candidate-time-edit"><label>Start (s)<input aria-label={`Candidate ${index + 1} start time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.startSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "startSeconds", Number(event.target.value))}/></label><label>End (s)<input aria-label={`Candidate ${index + 1} end time in seconds`} type="number" min="0" max={session.durationSeconds} step="0.05" value={burst.endSeconds.toFixed(2)} onChange={event => updateBurstTime(burst.id, "endSeconds", Number(event.target.value))}/></label></div>
      </div>) : <div className="no-candidates">No image-motion intervals were detected in this range.</div>}
    </section><div className="report-disclaimer"><CircleHelp size={15}/> Colour patches are still heuristic. The new region tracker narrows the search area but does not claim to recognise a Rubik’s Cube face or solve move.</div>
  </main></SiteLayout>;
}
