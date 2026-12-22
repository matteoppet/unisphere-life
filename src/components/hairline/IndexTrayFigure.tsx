import { useEffect, useRef } from "react";
import { formatDuration } from "@/lib/dateUtils";
import HL from "./hl-kernel";

const DAYS_MON = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAYS_SUN = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const N = 7;
const W = 82;
const H = 52;
const G = 14;
const TW = 22;
const TH = 7;
const TABS = [6, 30, 54];
const TK = 1.4;
const REST = -12;
const BACK = -22;
const FWD = 18;
const LIFT = 15;
const X0 = -5;
const X1 = W + 5;
const Y0 = -9;
const Y1 = (N - 1) * G + 9;
const WH = 19;
const WR = 6;
const WT = 2.4;

const LR = (pts: number[][]) =>
  pts[0][0] <= pts[pts.length - 1][0] ? pts : pts.slice().reverse();

interface IndexTrayFigureProps {
  dayHours?: number[];
  weekStartsOn?: 0 | 1;
  onSelectDayIndex?: (dayIndex: number) => void;
  framed?: boolean;
  className?: string;
}

export function IndexTrayFigure({
  dayHours,
  weekStartsOn = 1,
  onSelectDayIndex,
  framed = false,
  className,
}: IndexTrayFigureProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const readRef = useRef<HTMLSpanElement | null>(null);
  const dayHoursRef = useRef<number[] | undefined>(dayHours);
  const weekStartsOnRef = useRef<0 | 1>(weekStartsOn);
  const onSelectRef = useRef(onSelectDayIndex);
  const setActiveRef = useRef<(idx: number) => void>(() => {});

  dayHoursRef.current = dayHours;
  weekStartsOnRef.current = weekStartsOn;
  onSelectRef.current = onSelectDayIndex;

  const dayLabels = weekStartsOn === 0 ? DAYS_SUN : DAYS_MON;
  const totalMinutes = Math.round(
    (dayHours ?? []).reduce((sum, h) => sum + (Number.isFinite(h) ? h : 0), 0) * 60
  );
  const defaultReadout = dayHours
    ? `${formatDuration(totalMinutes)} this week`
    : "7-day deck";
  const defaultReadoutRef = useRef(defaultReadout);
  defaultReadoutRef.current = defaultReadout;

  useEffect(() => {
    const stageEl = stageRef.current;
    const readEl = readRef.current;
    if (!stageEl || !readEl) return;
    const stage = stageEl;
    const read = readEl;

    const {
      Cam,
      clamp,
      facing,
      fillet,
      fit,
      hull,
      open,
      poly,
      proj,
      rad,
      ringAt,
      rrect,
      run,
      seg,
      tdone,
      tset,
      tval,
      tween,
      disposer,
      mk,
      place,
      pointer,
      reflect,
      register,
    } = HL;

    const bag = disposer();
    const svg = mk(
      "svg",
      { viewBox: "0 0 400 320", class: "hl-svg", "aria-hidden": "true" },
      stage
    );

    const C = Cam(45, 0.5, 1.66);
    fit(
      C,
      [
        [X0, Y0, 0],
        [X1, Y1, -8],
        [X1, Y0, 0],
        [X0, Y1, 0],
        [X0, Y0, H + TH],
        [X1, Y0, H + TH + LIFT],
      ],
      200,
      166
    );

    const P = proj(C);
    const front = facing(C);
    const outer = rrect(X0, Y0, X1, Y1, WR, 6);
    const inner = rrect(X0 + WT, Y0 + WT, X1 - WT, Y1 - WT, WR - WT, 6);

    const iF = LR(ringAt(P, run(inner, front), WH));
    const oT = LR(ringAt(P, run(outer, front), WH));
    const oB = LR(ringAt(P, run(outer, front), 0));
    const hx = (X0 + X1) / 2;
    const onFront = (ring: unknown[]) =>
      ring.map((q: any) => P(q.u, Y1, q.v));

    const farPaths: [string, string][] = [
      [poly(hull(ringAt(P, outer, 0).concat(ringAt(P, outer, WH)))), "sil"],
      [poly(ringAt(P, inner, WH)), "nf"],
      [open(ringAt(P, run(inner, (q: unknown) => !front(q)), 2.5)), "nf lo"],
    ];

    const nearPaths: [string, string][] = [
      [poly([...iF, oT[oT.length - 1], ...oB.slice().reverse(), oT[0]]), "fo"],
      [open(oT), "nf lo"],
      [open(iF), "nf"],
      [open([oT[0], ...oB, oT[oT.length - 1]]), "nf sil"],
      [poly(onFront(rrect(hx - 11, 6.5, hx + 11, 12.5, 3, 5))), "nf"],
      [poly(onFront(rrect(hx - 9.4, 8, hx + 9.4, 11, 1.5, 5))), "nf lo"],
    ];

    const g = mk("g", {}, svg);
    reflect(svg, g, P, front, outer, 0, 14);
    for (const [d, cls] of farPaths) mk("path", { d, class: cls }, g);

    const cards: {
      n: number;
      t0: number;
      shape: number[][];
      back: SVGPathElement;
      face: SVGPathElement;
      head: SVGPathElement;
      rules: SVGPathElement;
      punch: SVGCircleElement[];
      a: unknown;
      z: unknown;
    }[] = [];

    for (let i = 0; i < N; i++) {
      const n = i + 1;
      const t0 = TABS[i % 3];
      const shape = fillet(
        [
          [0, 0],
          [W, 0],
          [W, H],
          [t0 + TW, H],
          [t0 + TW, H + TH],
          [t0, H + TH],
          [t0, H],
          [0, H],
        ],
        [1, 1, 3.2, 1.8, 2.4, 2.4, 1.8, 3.2]
      );
      const grp = mk("g", {}, g);
      const back = mk("path", { class: "lo" }, grp);
      const face = mk("path", { class: "sil" }, grp);
      const head = mk("path", { class: "nf" }, grp);
      const rules = mk("path", { class: "nf lo" }, grp);
      const punch: SVGCircleElement[] = [];
      for (let k = 0; k < 8; k++) {
        punch.push(
          mk(
            "circle",
            { r: 1.05, class: "dot " + (k === n - 1 ? "m" : "off") },
            grp
          )
        );
      }
      cards.push({
        n,
        t0,
        shape,
        back,
        face,
        head,
        rules,
        punch,
        a: tween(REST),
        z: tween(0),
      });
    }

    for (const [d, cls] of nearPaths) mk("path", { d, class: cls }, g);

    const top = (i: number) =>
      P(W / 2, i * G + H * Math.sin(rad(REST)), H * Math.cos(rad(REST)));
    const c0 = top(0);
    const c1 = top(1);
    const dVec = [c1[0] - c0[0], c1[1] - c0[1]];
    const px0 = P(0, 0, 0);
    const px1 = P(1, 0, 0);
    const ex = [px1[0] - px0[0], px1[1] - px0[1]];
    const HALF = W / 2 + 6;
    const det = dVec[0] * ex[1] - dVec[1] * ex[0];

    function hit([x, y]: [number, number]): number {
      const qx = x - c0[0];
      const qy = y - c0[1];
      const s = (qx * ex[1] - qy * ex[0]) / det;
      const r = (dVec[0] * qy - dVec[1] * qx) / det;
      if (Math.abs(r) > HALF || s < -0.5 || s > N + 0.6) return -1;
      return clamp(Math.round(s), 0, N - 1);
    }

    function drawCard(i: number, th: number, lift: number) {
      const cd = cards[i];
      const yb = i * G;
      const s = Math.sin(rad(th));
      const c = Math.cos(rad(th));
      const w = (u: number, v: number) => P(u, yb + v * s, v * c + lift);
      const wb = (u: number, v: number) =>
        P(u, yb + v * s - TK * c, v * c + TK * s + lift);
      const punchPts: number[][] = [];
      for (let k = 0; k < 8; k++) {
        punchPts.push(
          w(
            cd.t0 + TW / 2 + ((k % 4) - 1.5) * 3.6,
            H + TH / 2 + (0.5 - Math.floor(k / 4)) * 2.8
          )
        );
      }

      cd.back.setAttribute("d", poly(cd.shape.map((p) => wb(p[0], p[1]))));
      cd.face.setAttribute("d", poly(cd.shape.map((p) => w(p[0], p[1]))));
      cd.head.setAttribute("d", seg(w(6, H - 11), w(W - 6, H - 11)));
      cd.rules.setAttribute(
        "d",
        [H - 18, H - 25, H - 32, H - 39]
          .map((v) => seg(w(6, v), w(W - 6, v)))
          .join("")
      );
      cd.punch.forEach((el, k) => place(el, punchPts[k]));
    }

    const B = register(stage, (_dt: number, now: number) => {
      let moving = false;
      cards.forEach((cd, i) => {
        drawCard(i, tval(cd.a, now), tval(cd.z, now));
        if (!tdone(cd.a, now) || !tdone(cd.z, now)) moving = true;
      });
      return moving;
    });
    bag.add(B.unregister);

    let act = -1;
    const formatReadout = (a: number) => {
      if (a < 0) return defaultReadoutRef.current;
      const labels = weekStartsOnRef.current === 0 ? DAYS_SUN : DAYS_MON;
      const hrs = dayHoursRef.current?.[a];
      if (typeof hrs === "number") {
        return `${labels[a]} ${formatDuration(Math.round(hrs * 60))}`;
      }
      return labels[a];
    };

    function setActive(a: number) {
      if (a === act) return;
      const now = performance.now();
      const from = a >= 0 ? a : act;
      act = a;
      cards.forEach((cd, i) => {
        const delay = Math.abs(i - from) * 38;
        const th = a < 0 ? REST : i < a ? BACK : i > a ? FWD : 0;
        tset(cd.a, th, now, delay);
        tset(cd.z, a === i ? LIFT : 0, now, delay);
        cd.face.classList.toggle("hi", i === a);
        cd.head.classList.toggle("hi", i === a);
        cd.punch[cd.n - 1].classList.toggle("m", i !== a);
      });
      read.textContent = formatReadout(a);
      B.wake();
    }

    setActiveRef.current = setActive;
    read.textContent = defaultReadoutRef.current;
    bag.add(
      pointer(stage, {
        move: (p: [number, number]) => setActive(hit(p)),
        down: (p: [number, number]) => {
          const idx = hit(p);
          if (idx >= 0) onSelectRef.current?.(idx);
        },
        leave: () => setActive(-1),
      })
    );
    bag.add(() => stage.replaceChildren());

    return () => {
      bag.dispose();
    };
  }, []);

  return (
    <div className={className}>
      <div
        className={
          framed
            ? "relative overflow-hidden rounded-[var(--radius-md)] border border-[var(--color-rule)] bg-[var(--color-surface)]"
            : "relative overflow-hidden bg-[var(--color-surface)]"
        }
      >
        <div className="flex items-center justify-end px-3 pt-2">
          <span
            ref={readRef}
            className="font-mono-tabular text-xs text-[var(--color-ink-2)]"
          >
            {defaultReadout}
          </span>
        </div>
        <div
          ref={stageRef}
          aria-hidden="true"
          className="cursor-pointer"
        />
        {dayHours && (
          <div
            role="group"
            aria-label="Inspect daily study deck"
            className="grid grid-cols-7 gap-0.5 border-t border-[var(--color-rule)] bg-[var(--color-paper-2)] p-1"
          >
            {dayLabels.map((lbl, idx) => {
              const mins = Math.round((dayHours[idx] ?? 0) * 60);
              return (
                <button
                  key={lbl}
                  type="button"
                  onMouseEnter={() => setActiveRef.current(idx)}
                  onMouseLeave={() => setActiveRef.current(-1)}
                  onFocus={() => setActiveRef.current(idx)}
                  onBlur={() => setActiveRef.current(-1)}
                  onClick={() => onSelectDayIndex?.(idx)}
                  aria-label={`${lbl}: ${formatDuration(mins)} studied`}
                  className="flex min-h-[24px] flex-col items-center justify-center rounded-[var(--radius-sm)] px-0.5 py-0.5 text-[10px] font-medium text-[var(--color-ink-2)] hover:bg-[var(--color-surface)] hover:text-[var(--color-ink)]"
                >
                  <span>{lbl.slice(0, 2)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
