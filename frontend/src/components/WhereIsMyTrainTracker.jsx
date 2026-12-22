import { useEffect, useMemo, useRef, useState } from "react";
import {
  TrainFront, Play, Pause, RotateCcw, MapPin, Clock,
  Gauge, Navigation, Check, ArrowRight,
} from "lucide-react";

function toMinutes(hhmm, day = 1) {
  if (!hhmm || hhmm === "Start" || hhmm === "End" || hhmm === "—") return null;
  const [h, m] = String(hhmm).split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return (Number(day || 1) - 1) * 1440 + h * 60 + m;
}

function formatMinsToClock(totalMins) {
  const wrapped = ((Math.round(totalMins) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatDuration(mins) {
  const clamped = Math.max(0, Math.round(mins));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function WhereIsMyTrainTracker({ train, date, sourceLabel, liveExternalData }) {
  const stops = train?.stops || [];

  const timeline = useMemo(() => {
    return stops.map((s, idx) => {
      const arrMin = toMinutes(s.arrival, s.day);
      const depMin = toMinutes(s.departure, s.day);
      const refMin = arrMin ?? depMin ?? 0;
      const startRef = depMin ?? arrMin ?? 0;
      return { ...s, idx, arrMin, depMin, refMin, startRef };
    });
  }, [stops]);

  const startMin = timeline[0]?.startRef ?? 0;
  const endMin = timeline[timeline.length - 1]?.refMin ?? startMin + 60;
  const totalDuration = Math.max(1, endMin - startMin);
  const totalKm = timeline[timeline.length - 1]?.distanceKm || 0;

  const [nowDate, setNowDate] = useState(() => new Date());
  const [playbackMode, setPlaybackMode] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [scrubPercent, setScrubPercent] = useState(38);
  const rafRef = useRef(null);
  const lastTsRef = useRef(null);

  useEffect(() => {
    const id = setInterval(() => setNowDate(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  // Reset playback state cleanly when switching trains
  useEffect(() => {
    setPlaying(false);
    setPlaybackMode(false);
  }, [train?.id, train?.trainId]);

  // Smooth 60fps requestAnimationFrame playback
  useEffect(() => {
    if (!playing) {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      lastTsRef.current = null;
      return;
    }

    const SPEED_PERCENT_PER_SEC = 5.5;
    function step(ts) {
      if (lastTsRef.current === null) lastTsRef.current = ts;
      const dt = (ts - lastTsRef.current) / 1000;
      lastTsRef.current = ts;

      setScrubPercent(prev => {
        const next = prev + SPEED_PERCENT_PER_SEC * dt;
        if (next >= 100) {
          setPlaying(false);
          return 100;
        }
        return next;
      });
      rafRef.current = requestAnimationFrame(step);
    }
    rafRef.current = requestAnimationFrame(step);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing]);

  const todayStr = `${nowDate.getFullYear()}-${String(nowDate.getMonth() + 1).padStart(2, "0")}-${String(nowDate.getDate()).padStart(2, "0")}`;
  let realPercent = 0;
  let realPhase = "SCHEDULED";
  if (date < todayStr) {
    realPercent = 100;
    realPhase = "COMPLETED";
  } else if (date > todayStr) {
    realPercent = 0;
    realPhase = "SCHEDULED";
  } else {
    const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes() + nowDate.getSeconds() / 60;
    if (nowMin < startMin) {
      realPercent = 0;
      realPhase = "SCHEDULED";
    } else if (nowMin >= endMin) {
      realPercent = 100;
      realPhase = "COMPLETED";
    } else {
      realPercent = Math.max(0.5, Math.min(99.5, ((nowMin - startMin) / totalDuration) * 100));
      realPhase = "IN_TRANSIT";
    }
  }

  const effectivePercent = playbackMode ? scrubPercent : realPercent;
  const effectivePhase = playbackMode
    ? (scrubPercent <= 0 ? "SCHEDULED" : scrubPercent >= 100 ? "COMPLETED" : "IN_TRANSIT")
    : realPhase;

  const currentElapsedMin = (effectivePercent / 100) * totalDuration;
  const currentAbsoluteMin = startMin + currentElapsedMin;
  const remainingMin = Math.max(0, totalDuration - currentElapsedMin);

  const segment = useMemo(() => {
    if (timeline.length < 2) {
      return { fromIdx: 0, toIdx: 0, localRatio: 0, currentKm: 0, distanceToNext: 0, speedKmh: 0 };
    }
    if (effectivePercent <= 0) {
      return {
        fromIdx: 0,
        toIdx: 1,
        localRatio: 0,
        currentKm: 0,
        distanceToNext: timeline[1].distanceKm - timeline[0].distanceKm,
        speedKmh: 0,
      };
    }
    if (effectivePercent >= 100) {
      const last = timeline.length - 1;
      return { fromIdx: last, toIdx: last, localRatio: 1, currentKm: totalKm, distanceToNext: 0, speedKmh: 0 };
    }

    let fromIdx = 0;
    for (let i = 0; i < timeline.length - 1; i += 1) {
      const segStart = timeline[i].startRef;
      const segEnd = timeline[i + 1].refMin;
      if (currentAbsoluteMin >= segStart && currentAbsoluteMin <= segEnd) {
        fromIdx = i;
        break;
      }
      if (currentAbsoluteMin > segEnd) fromIdx = i;
    }

    const fromStop = timeline[fromIdx];
    const toStop = timeline[Math.min(timeline.length - 1, fromIdx + 1)];
    const segDur = Math.max(1, toStop.refMin - fromStop.startRef);
    const localRatio = Math.max(0, Math.min(1, (currentAbsoluteMin - fromStop.startRef) / segDur));
    const segDist = Math.max(0, toStop.distanceKm - fromStop.distanceKm);
    const currentKm = Math.round(fromStop.distanceKm + segDist * localRatio);
    const distanceToNext = Math.max(0, toStop.distanceKm - currentKm);
    const speedKmh = Math.round((segDist / segDur) * 60);

    return {
      fromIdx,
      toIdx: Math.min(timeline.length - 1, fromIdx + 1),
      localRatio,
      currentKm,
      distanceToNext,
      speedKmh,
    };
  }, [timeline, effectivePercent, currentAbsoluteMin, totalKm]);

  const fromStop = timeline[segment.fromIdx] || {};
  const nextStop = timeline[segment.toIdx] || {};
  const origin = timeline[0] || {};
  const dest = timeline[timeline.length - 1] || {};

  const visualTrainPercent = timeline.length > 1
    ? ((segment.fromIdx + (segment.fromIdx === segment.toIdx ? 0 : segment.localRatio)) / (timeline.length - 1)) * 100
    : 0;

  function startPlayback() {
    setPlaybackMode(true);
    if (scrubPercent >= 99.5) setScrubPercent(0);
    setPlaying(true);
  }

  return (
    <div className="wimt-shell">
      <div className={`wimt-banner ${effectivePhase.toLowerCase()}`}>
        <div className="wimt-banner-left">
          <div className="wimt-pulse-wrap">
            {effectivePhase === "IN_TRANSIT" && <span className="wimt-pulse-ring" />}
            <TrainFront size={18} />
          </div>
          <div>
            <strong>#{train.trainNumber || train.number} {train.trainName || train.name}</strong>
            <span>
              {effectivePhase === "IN_TRANSIT"
                ? `Crossed ${fromStop.station} · ${segment.distanceToNext} km to ${nextStop.station}`
                : effectivePhase === "COMPLETED"
                  ? `Arrived at ${dest.station} (${dest.code})`
                  : `Scheduled from ${origin.station} at ${origin.departure}`}
            </span>
          </div>
        </div>
        <div className="wimt-banner-right">
          <span className="wimt-clock-pill tnum">
            <Clock size={12} />
            {playbackMode
              ? formatMinsToClock(currentAbsoluteMin)
              : nowDate.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
          <small>{playbackMode ? "Route playback" : (sourceLabel || "Timetable tracking")}</small>
        </div>
      </div>

      <div className="wimt-metrics">
        <div className="wimt-metric">
          <Navigation size={15} />
          <div>
            <small>Next stop</small>
            <strong>{effectivePhase === "COMPLETED" ? "Destination" : `${nextStop.station} · PF ${nextStop.platform}`}</strong>
          </div>
        </div>
        <div className="wimt-metric">
          <MapPin size={15} />
          <div>
            <small>Distance left</small>
            <strong className="tnum">{effectivePhase === "COMPLETED" ? "0 km" : `${segment.distanceToNext} km`}</strong>
          </div>
        </div>
        <div className="wimt-metric">
          <Gauge size={15} />
          <div>
            <small>Segment speed</small>
            <strong className="tnum">{effectivePhase === "IN_TRANSIT" ? `${segment.speedKmh} km/h` : "—"}</strong>
          </div>
        </div>
        <div className="wimt-metric">
          <Clock size={15} />
          <div>
            <small>{effectivePhase === "COMPLETED" ? "Status" : "Time remaining"}</small>
            <strong className="tnum">{effectivePhase === "COMPLETED" ? "Arrived" : formatDuration(remainingMin)}</strong>
          </div>
        </div>
      </div>

      <div className="wimt-horiz-track-card">
        <div className="wimt-horiz-labels tnum">
          <span><strong>{origin.code}</strong> {origin.departure}</span>
          <span className="wimt-mid-status">{segment.currentKm} / {totalKm} km · {Math.round(effectivePercent)}%</span>
          <span><strong>{dest.code}</strong> {dest.arrival}</span>
        </div>
        <div className="wimt-horiz-rail">
          <div className="wimt-horiz-fill" style={{ width: `${effectivePercent}%` }} />
          <div className="wimt-horiz-train" style={{ left: `${effectivePercent}%` }}>
            <TrainFront size={12} />
          </div>
        </div>
      </div>

      <div className="wimt-controls">
        <div className="wimt-mode-pills">
          <button
            type="button"
            className={!playbackMode ? "active" : ""}
            onClick={() => { setPlaying(false); setPlaybackMode(false); }}
          >
            <span className="live-dot" /> Live clock
          </button>
          <button
            type="button"
            className={playbackMode ? "active" : ""}
            onClick={() => setPlaybackMode(true)}
          >
            Playback
          </button>
        </div>

        <div className="wimt-playback-bar">
          <button
            type="button"
            className="wimt-play-btn"
            onClick={() => (playing ? setPlaying(false) : startPlayback())}
          >
            {playing ? <Pause size={13} /> : <Play size={13} />}
            {playing ? "Pause" : "Play route"}
          </button>
          <input
            type="range"
            min="0"
            max="100"
            step="0.2"
            value={effectivePercent}
            aria-label="Scrub train position"
            onChange={e => {
              setPlaybackMode(true);
              setPlaying(false);
              setScrubPercent(Number(e.target.value));
            }}
          />
          <button
            type="button"
            className="wimt-reset-btn"
            onClick={() => { setPlaybackMode(true); setPlaying(false); setScrubPercent(0); }}
            title="Restart from origin"
          >
            <RotateCcw size={13} />
          </button>
        </div>
      </div>

      {liveExternalData && (
        <pre className="live-json-box">{JSON.stringify(liveExternalData, null, 2)}</pre>
      )}

      <div className="wimt-track-container">
        <div className="wimt-track-head">
          <span>Arrival</span>
          <span>Station</span>
          <span>Departure</span>
        </div>

        <div className="wimt-track-body">
          <div className="wimt-rail-col" aria-hidden="true">
            <div className="wimt-rail-base" />
            <div className="wimt-rail-progress" style={{ height: `${visualTrainPercent}%` }} />
            <div
              className={`wimt-train-marker ${effectivePhase === "IN_TRANSIT" ? "moving" : ""}`}
              style={{ top: `${visualTrainPercent}%` }}
            >
              <TrainFront size={14} />
            </div>
          </div>

          <div className="wimt-stops-list">
            {timeline.map((s, idx) => {
              const isPassed = effectivePhase === "COMPLETED" || (effectivePhase === "IN_TRANSIT" && idx < segment.fromIdx);
              const isCurrentOrigin = effectivePhase === "IN_TRANSIT" && idx === segment.fromIdx;
              const isNextTarget = effectivePhase === "IN_TRANSIT" && idx === segment.toIdx && segment.toIdx !== segment.fromIdx;
              const rowClass = isPassed
                ? "passed"
                : isCurrentOrigin
                  ? "current"
                  : isNextTarget
                    ? "next"
                    : "upcoming";

              return (
                <div className={`wimt-stop-row ${rowClass}`} key={`${s.code}-${idx}`}>
                  <div className="wimt-time-col tnum">
                    <strong>{s.arrival === "Start" ? "—" : s.arrival}</strong>
                    <small>Day {s.day}</small>
                  </div>

                  <div className="wimt-node-col">
                    <span className={`wimt-station-dot ${rowClass}`}>
                      {isPassed && <Check size={9} strokeWidth={3} />}
                    </span>
                  </div>

                  <div className="wimt-station-info">
                    <div className="wimt-station-title">
                      <strong>{s.station}</strong>
                      <span className="wimt-code">{s.code}</span>
                      <span className="platform-chip">PF {s.platform}</span>
                      {isNextTarget && (
                        <span className="wimt-next-chip tnum">
                          <ArrowRight size={10} /> {segment.distanceToNext} km
                        </span>
                      )}
                    </div>
                    <div className="wimt-station-meta tnum">
                      <span>{s.distanceKm} km</span>
                      <span>Halt {s.halt}</span>
                      {isCurrentOrigin && segment.fromIdx !== segment.toIdx && (
                        <span className="wimt-between-msg">
                          Between {s.station} and {nextStop.station} ({Math.round(segment.localRatio * 100)}%)
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="wimt-time-col dep tnum">
                    <strong>{s.departure === "End" ? "—" : s.departure}</strong>
                    <small>{s.departure === "End" ? "End" : `PF ${s.platform}`}</small>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
