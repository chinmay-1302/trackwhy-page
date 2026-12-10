import { useEffect, useRef, useState } from "react";

import {
  demoClips,
  type DemoClip,
  type VisitorAnswer,
} from "@/data/demo-clips";
import { track } from "@/lib/analytics";
import { withBase } from "@/lib/base";

const ANSWERS: { value: VisitorAnswer; label: string; hint: string }[] = [
  {
    value: "miss",
    label: "Missed detection",
    hint: "Someone visible has no tracker box.",
  },
  {
    value: "identity_change",
    label: "Identity change",
    hint: "A person's ID number switches.",
  },
  {
    value: "no_error",
    label: "Nothing wrong",
    hint: "The tracker looks fine to me.",
  },
];

type Outcome = "match" | "mismatch" | "unscored";

const METRIC_SAYS: Record<VisitorAnswer, string> = {
  miss: "It counted a missed detection.",
  identity_change: "It counted an identity switch.",
  no_error: "It counted no error.",
};

// Observers answered "no_error_visible"; fold that into the visitor's "Nothing wrong".
function normalize(value: string): VisitorAnswer | null {
  if (value === "no_error" || value === "no_error_visible") return "no_error";
  if (value === "miss" || value === "identity_change") return value;
  return null;
}

function outcomeFor(clip: DemoClip, answer: VisitorAnswer): Outcome {
  if (clip.metric === null) return "unscored";
  return answer === clip.metric ? "match" : "mismatch";
}

function Check() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 10.5l3.2 3.2L15 7" />
    </svg>
  );
}

function Cross() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M6 6l8 8M14 6l-8 8" />
    </svg>
  );
}

export function FailureDemo() {
  const [index, setIndex] = useState(0);
  const [selected, setSelected] = useState<VisitorAnswer | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [results, setResults] = useState<(Outcome | undefined)[]>(() =>
    demoClips.map(() => undefined),
  );
  const sfRef = useRef<HTMLVideoElement>(null);
  const gtRef = useRef<HTMLVideoElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLElement>(null);
  const startedRef = useRef(false);

  const clip = demoClips[index];
  const nextClip = demoClips[index + 1];
  const isLast = index === demoClips.length - 1;
  const outcome = submitted && selected ? outcomeFor(clip, selected) : null;

  const scored = results.filter((r) => r === "match" || r === "mismatch");
  const matched = results.filter((r) => r === "match").length;

  useEffect(() => {
    const video = sfRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => undefined);
  }, [index, submitted]);

  useEffect(() => {
    if (!submitted) return;
    const left = sfRef.current;
    const right = gtRef.current;
    if (!left || !right) return;
    const sync = () => {
      if (Math.abs(left.currentTime - right.currentTime) > 0.12) {
        right.currentTime = left.currentTime;
      }
    };
    left.addEventListener("timeupdate", sync);
    void left.play().catch(() => undefined);
    void right.play().catch(() => undefined);
    return () => left.removeEventListener("timeupdate", sync);
  }, [submitted, index]);

  function pick(answer: VisitorAnswer) {
    setSelected(answer);
    if (!startedRef.current) {
      startedRef.current = true;
      track("quiz_started", { clip_id: clip.clip_id });
    }
  }

  function check() {
    if (!selected || submitted) return;
    const result = outcomeFor(clip, selected);
    const next = [...results];
    next[index] = result;
    setSubmitted(true);
    setResults(next);
    track("quiz_answer_checked", {
      clip_id: clip.clip_id,
      clip_number: index + 1,
      answer: selected,
      outcome: result,
    });
    if (isLast) {
      track("quiz_completed", {
        matched: next.filter((r) => r === "match").length,
        scored: next.filter((r) => r === "match" || r === "mismatch").length,
      });
    }
  }

  function advance() {
    setSelected(null);
    setSubmitted(false);
    if (isLast) {
      setResults(demoClips.map(() => undefined));
      setIndex(0);
    } else {
      setIndex((i) => i + 1);
    }
    actionRef.current?.focus({ preventScroll: true });
    // On small screens the new clip starts above the fold; bring it back.
    const top = rootRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) {
      const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
      rootRef.current?.scrollIntoView({
        block: "start",
        behavior: reduce ? "auto" : "smooth",
      });
    }
  }

  // Who picked each option, shown on the cards after checking.
  const voters: Record<VisitorAnswer, string[]> = {
    miss: [],
    identity_change: [],
    no_error: [],
  };
  if (submitted) {
    const add = (who: string, value: string) => {
      const key = normalize(value);
      if (key) voters[key].push(who);
    };
    add("Observer A", clip.observer_a);
    add("Observer B", clip.observer_b);
    add("Qwen3.8-27B", clip.model);
  }

  const banner =
    outcome === "match"
      ? { title: "You agree with TrackEval.", body: METRIC_SAYS[clip.metric!] }
      : outcome === "mismatch"
        ? { title: "TrackEval disagrees.", body: METRIC_SAYS[clip.metric!] }
        : outcome === "unscored"
          ? {
              title: "Not scored.",
              body: "TrackEval blamed this event on a false-positive identity hijack (drift), which isn't one of the three options.",
            }
          : null;

  return (
    <section ref={rootRef} className="qz not-prose" aria-label="Can you spot the failure?">
      <div className="qz-head">
        <div className="qz-kicker">Can you spot the failure?</div>
        <div className="qz-count">
          Clip {index + 1} of {demoClips.length}
          <span className="qz-id"> · {clip.clip_id}</span>
        </div>
      </div>

      <div className="sr-only">{clip.alt}</div>

      {submitted ? (
        <div className="qz-videos two">
          <figure>
            <video
              ref={sfRef}
              src={withBase(clip.video)}
              poster={withBase(clip.poster)}
              muted
              loop
              playsInline
              controls
              preload="auto"
            />
            <figcaption>What you saw (supervision-free)</figcaption>
          </figure>
          <figure>
            <video
              ref={gtRef}
              src={withBase(clip.video_gt)}
              muted
              loop
              playsInline
              controls
              preload="auto"
            />
            <figcaption>With ground truth overlaid</figcaption>
          </figure>
        </div>
      ) : (
        <div className="qz-videos">
          <video
            ref={sfRef}
            src={withBase(clip.video)}
            poster={withBase(clip.poster)}
            muted
            loop
            playsInline
            controls
            autoPlay
            preload="auto"
          />
        </div>
      )}

      {nextClip && (
        <link rel="preload" as="image" href={withBase(nextClip.poster)} />
      )}

      <fieldset className="qz-options" disabled={submitted}>
        <legend className="qz-legend">What went wrong in this clip?</legend>
        {ANSWERS.map((item) => {
          const isPicked = selected === item.value;
          const isMetric = submitted && clip.metric === item.value;
          let state = "";
          if (submitted) {
            if (isMetric) state = "is-right";
            else if (isPicked && outcome === "mismatch") state = "is-wrong";
            else if (isPicked) state = "is-neutral";
            else state = "is-dim";
          }
          const tags = [
            ...(submitted && isPicked ? ["You"] : []),
            ...(isMetric ? ["TrackEval"] : []),
            ...voters[item.value],
          ];
          return (
            <label
              key={item.value}
              className={`qz-option ${isPicked ? "is-picked" : ""} ${state}`}
            >
              <input
                type="radio"
                name={`qz-${clip.clip_id}`}
                value={item.value}
                checked={isPicked}
                onChange={() => pick(item.value)}
              />
              <span className="qz-mark" aria-hidden="true">
                {state === "is-right" ? (
                  <Check />
                ) : state === "is-wrong" ? (
                  <Cross />
                ) : null}
              </span>
              <span className="qz-text">
                <span className="qz-label">{item.label}</span>
                {submitted ? (
                  <span className="qz-tags">
                    {tags.length === 0 ? (
                      <span className="qz-none">No one</span>
                    ) : (
                      tags.map((t) => (
                        <span
                          key={t}
                          className={`qz-tag ${t === "You" ? "you" : ""} ${t === "TrackEval" ? "metric" : ""}`}
                        >
                          {t}
                        </span>
                      ))
                    )}
                  </span>
                ) : (
                  <span className="qz-hint">{item.hint}</span>
                )}
              </span>
            </label>
          );
        })}
      </fieldset>

      <div aria-live="polite">
        {banner && (
          <div className={`qz-result ${outcome}`}>
            <div className="qz-verdict">
              <span className="qz-badge" aria-hidden="true">
                {outcome === "match" ? (
                  <Check />
                ) : outcome === "mismatch" ? (
                  <Cross />
                ) : (
                  "–"
                )}
              </span>
              <div>
                <strong>{banner.title}</strong> {banner.body}
              </div>
            </div>
            <div className="qz-note">{clip.note}</div>
            <div className="qz-cond">
              Attributor condition <code>{clip.condition}</code>
            </div>
          </div>
        )}
      </div>

      <div className="qz-foot">
        <div className="qz-progress">
          <ol aria-label="Your answers so far">
            {results.map((r, i) => (
              <li
                key={i}
                className={`${r ?? ""} ${i === index ? "current" : ""}`}
                title={`Clip ${i + 1}${r ? `: ${r === "match" ? "matched TrackEval" : r === "mismatch" ? "TrackEval disagreed" : "not scored"}` : ""}`}
              />
            ))}
          </ol>
          <div className="qz-score">
            {submitted && isLast
              ? `Done: you matched TrackEval on ${matched} of ${scored.length}. Observers in our study matched it on 56–59%.`
              : scored.length === 0
                ? "Pick an answer, then check it."
                : `You matched TrackEval on ${matched} of ${scored.length}.`}
          </div>
        </div>
        <button
          ref={actionRef}
          type="button"
          className="qz-action"
          onClick={submitted ? advance : check}
          disabled={!submitted && !selected}
        >
          {submitted ? (isLast ? "Play again" : "Next clip →") : "Check answer"}
        </button>
      </div>

      <div className="qz-footnote">
        Twelve clips, stratified to match the paper: four misses observers
        called clean, three misses that flipped once convention knowledge was
        supplied, three identity changes, and two drift cases. In our study,
        observers agreed with the metric on 56–59% of clips like these; naive
        observers detected 70% of misses and 5 of 5 identity changes.
      </div>
    </section>
  );
}
