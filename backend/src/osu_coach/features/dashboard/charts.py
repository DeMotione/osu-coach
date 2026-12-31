"""Chart-ready aggregations of a :class:`~osu_coach.domain.player.Profile` and of one play.

These are the numbers behind the app's charts that aren't part of the profile itself: where on the playfield the
player misses clearly more than usual, the hit-timing histogram, streams binned along the map / the session, slider misses by length
and speed, hit results by approach rate, and a weighted random sample of clicks. All of them work on the
profile's notes as a data frame (:mod:`osu_coach.common.frames`) and respect the difficulty weights (column ``w``).
"""

from __future__ import annotations

import datetime as dt
import math

import numpy as np
import pandas as pd

from osu_coach.common import frames
from osu_coach.common.weighted import played_notes
from osu_coach.domain.player import Profile
from osu_coach.domain.player.measures.aim_spots import hot_spots, jump_spots, landed, past_or_short

# ------------------------------------------------------------------ helpers


def played(p: Profile) -> pd.DataFrame:
    """Notes that were reached in the play, without spinners."""
    return played_notes(frames.objects(p))


def weights(df: pd.DataFrame) -> np.ndarray:
    """Difficulty weight of every row (its replay's weight), 1 if there are none."""
    return df["w"].to_numpy(float) if "w" in df else np.ones(len(df))


# ------------------------------------------------------------------ aim
HEAT_KINDS = ("misses", "slider_ends")
AIM_MISSES = (
    "aim",
    "lost",
)  # the miss reasons of the aim: pressed beside the note, or no press with the cursor far off
STREAM_RUN = 3  # notes at 1/4 or faster that make a burst or a stream (as the miss causes count them)
ABOVE_LEVEL = 1.5  # ★ above the player's level from which a play doesn't count on the map at all


def aim_heat(O: pd.DataFrame, kind: str, level: float | None = None) -> dict:
    """Where on the playfield (as the player saw it, y down) the player misses clearly more than usual
    (:func:`~osu_coach.domain.player.measures.aim_spots.hot_spots`). ``misses``: the notes that test the aim, each at
    its position: the notes of a tight burst or stream (its circles overlapping) after its first are left out (missing
    them is tapping or following the stream; a spaced stream's notes count, as the cursor travels to each: flow aim),
    and a miss of the tapping (early, late, notelock, no press with the cursor on the note) counts as a note not
    missed. ``slider_ends``: the ends of the sliders whose head was hit, at the end. Every play counts at its
    weight (by its stars against the player's ``level``), and not at all more than :data:`ABOVE_LEVEL` above it.
    The misses with any heat come with their position, heat and ratio."""
    P = played_notes(O) if len(O) else O

    def col(name: str, default) -> np.ndarray:
        return P[name].to_numpy() if name in P else np.full(len(P), default)

    w = weights(P)
    stars = pd.to_numeric(pd.Series(col("stars", np.nan)), errors="coerce").to_numpy(float)
    hard = (stars > level + ABOVE_LEVEL) if level is not None and math.isfinite(level) else np.zeros(len(P), bool)
    keys = col("replay_key", "")
    kinds = col("kind", "circle")
    head_hit = col("head_hit", True).astype(bool)
    stream_notes = tapping = 0
    if kind == "slider_ends":
        keep = (kinds == "slider") & head_hit
        x, y = col("end_x", np.nan).astype(float), col("end_y", np.nan).astype(float)
        missed = col("end_missed", False).astype(bool)
    else:
        tight = ~col("spaced_stream", False).astype(bool)
        in_run = (col("run_len", 1).astype(int) >= STREAM_RUN) & (col("run_pos", 0).astype(int) > 0) & tight
        aimed = pd.Series(col("miss_reason", None)).isin(AIM_MISSES).to_numpy()
        keep = ~in_run
        x, y = col("x", np.nan).astype(float), col("y", np.nan).astype(float)
        missed = ~head_hit & aimed
        stream_notes = int((in_run & ~hard).sum())
        tapping = int((keep & ~hard & ~head_hit & ~aimed).sum())
    hard_plays = len(set(keys[keep & hard].tolist()))
    keep = keep & ~hard & (w > 0) & np.isfinite(x) & np.isfinite(y)
    spots = hot_spots(x[keep], y[keep], w[keep], missed[keep])
    hot = spots.heat > 0
    mx, my = x[keep & missed], y[keep & missed]
    return {
        "average": spots.average,
        "notes": int(keep.sum()),
        "misses": int((keep & missed).sum()),
        "plays": len(set(keys[keep].tolist())),
        "level": level,
        "stream_notes": stream_notes,
        "tapping_misses": tapping,
        "hard_plays": hard_plays,
        "x": mx[hot],
        "y": my[hot],
        "heat": spots.heat[hot],
        "ratio": spots.ratio[hot],
    }


LANDED_DRAWN = 600  # missed clicks drawn on a map at most: a random sample of more
JUMP_MIN = 1.0  # circle widths from the previous note that make a jump (as the clicks along the jump count them)


def over_under(O: pd.DataFrame, level: float | None = None) -> dict:
    """Which movements the player overaims and which they underaim: every jump at where its note was from where the
    cursor started (osu!px, y down), those missed by aim with the closest click past the note (``over``) and short of
    it (``under``), each with the misses of the movements missed that way clearly more than usual
    (:func:`~osu_coach.domain.player.measures.aim_spots.jump_spots`), and where the missed clicks landed around the
    note (``landed_x``, ``landed_y``: circle radii, at most :data:`LANDED_DRAWN`, #215). A click more to the side than along the jump is
    neither (``beside``). Counted: the jumps that were clicked, without the later notes of tight streams, at their
    play's weight; no plays far above the ``level``, as in :func:`aim_heat`."""
    P = played_notes(O) if len(O) else O
    if not len(P):
        nothing = {"average": math.nan, "misses": 0, "x": [], "y": [], "heat": [], "ratio": [],
                   "landed_x": [], "landed_y": []}  # fmt: skip
        return {
            "jumps": 0, "misses": 0, "beside": 0, "plays": 0, "hard_plays": 0, "over": nothing, "under": nothing,
        }  # fmt: skip
    w = weights(P)
    stars = pd.to_numeric(P["stars"], errors="coerce").to_numpy(float) if "stars" in P else np.full(len(P), np.nan)
    hard = (stars > level + ABOVE_LEVEL) if level is not None and math.isfinite(level) else np.zeros(len(P), bool)
    along, cross = P["along"].to_numpy(float), P["cross"].to_numpy(float)
    dx, dy = (P["x"] - P["start_x"]).to_numpy(float), (P["y"] - P["start_y"]).to_numpy(float)
    aimed = ~P["head_hit"].to_numpy(bool) & (P["miss_reason"] == "aim").to_numpy(bool)
    tight = (P["run_len"] >= STREAM_RUN) & (P["run_pos"] > 0) & ~P["spaced_stream"].astype(bool)
    jumps = (P["dist_norm"].to_numpy(float) >= JUMP_MIN) & ~tight.to_numpy(bool)
    jumps &= (P["head_hit"].to_numpy(bool) | aimed) & (w > 0)
    jumps &= np.isfinite(along) & np.isfinite(cross) & np.isfinite(dx) & np.isfinite(dy)
    keep = jumps & ~hard
    keys = P["replay_key"].to_numpy()
    past, short = past_or_short(along, cross)

    def spots(way: np.ndarray) -> dict:
        missed = (aimed & way)[keep]
        s = jump_spots(dx[keep], dy[keep], w[keep], missed)
        hot = s.heat > 0
        lx, ly = landed(*(v[keep][missed] for v in (along, cross, dx, dy)))
        if len(lx) > LANDED_DRAWN:
            some = np.sort(np.random.default_rng(0).choice(len(lx), LANDED_DRAWN, replace=False))
            lx, ly = lx[some], ly[some]
        return {
            "average": s.average,
            "misses": int(missed.sum()),
            "x": dx[keep][missed][hot],
            "y": dy[keep][missed][hot],
            "heat": s.heat[hot],
            "ratio": s.ratio[hot],
            "landed_x": lx,
            "landed_y": ly,
        }

    return {
        "jumps": int(keep.sum()),
        "misses": int((keep & aimed).sum()),
        "beside": int((keep & aimed & ~past & ~short).sum()),
        "plays": len(set(keys[keep].tolist())),
        "hard_plays": len(set(keys[jumps & hard].tolist())),
        "over": spots(past),
        "under": spots(short),
    }


def notes_of_plays(
    p: Profile,
    stars: tuple[float | None, float | None] = (None, None),
    since: dt.datetime | None = None,
    until: dt.datetime | None = None,
) -> pd.DataFrame:
    """The notes (``p.objects``) of the plays rated ``stars`` (low, high ★, both included; ``None``: no limit) and
    played from ``since`` up to ``until`` (not included; naive times are UTC, as in replays). Plays without a star
    rating or a date are left out once that is limited."""
    R = frames.replays(p)
    keep = np.ones(len(R), bool)
    low, high = stars
    if low is not None or high is not None:
        s = pd.to_numeric(R["stars"], errors="coerce").to_numpy(float) if "stars" in R else np.full(len(R), np.nan)
        keep &= (s >= (-np.inf if low is None else low - 1e-9)) & (s <= (np.inf if high is None else high + 1e-9))
    if since is not None or until is not None:
        d = pd.to_datetime(R["date"], utc=True, errors="coerce") if "date" in R else pd.Series(pd.NaT, index=R.index)
        if since is not None:
            keep &= (d >= _utc(since)).to_numpy(bool)
        if until is not None:
            keep &= (d < _utc(until)).to_numpy(bool)
    O = frames.objects(p)
    return O[O["replay_key"].isin(R.loc[keep, "key"])]


def _utc(t: dt.datetime) -> pd.Timestamp:
    ts = pd.Timestamp(t)
    return ts.tz_localize("UTC") if ts.tzinfo is None else ts.tz_convert("UTC")


# ------------------------------------------------------------------ tapping
TIMING_RANGE_MS = 150
TIMING_BIN_MS = 3


def timing_histogram(p: Profile) -> dict:
    """Weighted hit counts per :data:`TIMING_BIN_MS` ms of hit error (real time, −150…+150 ms), one series
    per result (300 / 100 / 50), the weighted average error, each result's share of the hits and ``total`` =
    the weight of all hits shown (a bin's share of all hits = its count / total)."""
    P = played(p)
    H = P[P["head_hit"]].dropna(subset=["err_real"])
    H = H[H["err_real"].abs() <= TIMING_RANGE_MS]
    edges = np.arange(-TIMING_RANGE_MS, TIMING_RANGE_MS + TIMING_BIN_MS, TIMING_BIN_MS)
    counts, shares = {}, {}
    for res in (300, 100, 50):
        sel = H["head_result"] == res
        c, _ = np.histogram(H.loc[sel, "err_real"], bins=edges, weights=weights(H[sel]))
        counts[res] = c.tolist()
        shares[res] = float(weights(H[sel]).sum())
    scored = sum(shares.values())
    total = float(weights(H).sum())
    mean = float(np.average(H["err_real"], weights=weights(H))) if len(H) and total > 0 else math.nan
    return {
        "centers": ((edges[:-1] + edges[1:]) / 2).tolist(),
        "counts": counts,
        "total": total,
        "shares": {r: (v / scored if scored else math.nan) for r, v in shares.items()},
        "mean": mean,
    }


STREAM_BAND = 20  # BPM per band in "streams over time"
STREAM_BAND_MIN = 200  # notes a band needs to be offered
STREAM_MIN_NOTES = 100  # stream notes needed for the chart at all
STREAM_BIN_MIN = 30  # notes a point needs
STREAM_UR_MIN = 20  # hits a point needs for its UR
STREAM_STEPS = {"map": ("map_min", 0.5), "session": ("session_min", 5.0)}  # minutes per point
SESSION_GAP_S = 3600


def stream_notes(p: Profile) -> pd.DataFrame:
    """Stream / burst notes (7+ in a row) with the minute in the map, the minute in the session (plays less
    than an hour apart) and a :data:`STREAM_BAND`-BPM band."""
    P = played(p)
    S = P[P["pattern"].isin(["stream", "burst", "spaced"]) & P["stream_bpm"].notna() & (P["run_len"] >= 7)].copy()
    if S.empty:
        return S
    S["map_min"] = S["time"] / 60000.0
    dates = frames.replays(p).set_index("key")["date"]
    order = dates.sort_values()
    start, last, sess = {}, None, None
    for k, d in order.items():
        if last is None or (d - last).total_seconds() > SESSION_GAP_S:
            sess = d
        start[k], last = sess, d
    S["session_min"] = [
        ((dates[k] - start[k]).total_seconds() + t / 1000) / 60.0 for k, t in zip(S["replay_key"], S["time"])
    ]
    S["band"] = (S["stream_bpm"] // STREAM_BAND * STREAM_BAND).astype(int)
    return S


def stream_bins(S: pd.DataFrame, xcol: str, step: float) -> pd.DataFrame:
    """Per time bin: weighted miss rate (%), UR (each play's own average taken out first, so different plays
    don't inflate it) and notes. ``x`` = start of the bin."""
    rows = []
    S = S.assign(
        xb=(S[xcol] // step * step), err0=S["err_real"] - S.groupby("replay_key")["err_real"].transform("mean")
    )
    for xb, g in S.groupby("xb"):
        h = g["head_hit"].astype(bool) & g["err0"].notna()
        if len(g) < STREAM_BIN_MIN:
            continue
        w = g["w"].to_numpy(float) if "w" in g else np.ones(len(g))
        miss = float(np.average(~g["head_hit"].astype(bool), weights=w)) if w.sum() else math.nan
        ur = (
            float(np.sqrt(np.average(g.loc[h, "err0"] ** 2, weights=g.loc[h, "w"]))) * 10
            if h.sum() >= STREAM_UR_MIN
            else math.nan
        )
        rows.append({"x": float(xb), "miss_rate": miss * 100, "ur": ur, "n": int(len(g))})
    return pd.DataFrame(rows, columns=["x", "miss_rate", "ur", "n"])


def stream_time_series(p: Profile) -> dict | None:
    """Streams over time: for all streams together (``"overall"``) and every BPM band with
    :data:`STREAM_BAND_MIN`+ notes, the bins of :func:`stream_bins` along the map and along the session.
    None with fewer than :data:`STREAM_MIN_NOTES` stream notes."""
    S = stream_notes(p)
    if S.empty or len(S) < STREAM_MIN_NOTES:
        return None
    counts = S["band"].value_counts()
    bands = sorted(int(b) for b in counts.index if counts[b] >= STREAM_BAND_MIN)
    out = {"bands": bands, "band_width": STREAM_BAND, "notes": int(len(S)), "series": {}}
    for along, (xcol, step) in STREAM_STEPS.items():
        series = {"overall": stream_bins(S, xcol, step)}
        for b in bands:
            series[str(b)] = stream_bins(S[S["band"] == b], xcol, step)
        out["series"][along] = {"step": step, "lines": series}
    return out


def fall_behind_by_speed(cb: pd.DataFrame | None) -> dict:
    """Per stream speed (``curves_bpm`` of the stamina-in-long-streams result): error at the first and last
    point (% of the time between notes), the last note measured, and the speed where it rises most."""
    if cb is None or len(cb) < 3:
        return {"groups": [], "worst": None}
    last = (
        cb.sort_values("pos")
        .groupby("group")
        .agg(first=("rel_err", "first"), last=("rel_err", "last"), notes=("pos", "max"))
    )
    last["rise"] = last["last"] - last["first"]
    worst = last["rise"].idxmax() if len(last) else None
    groups = [
        {
            "group": str(g),
            "first": float(r["first"]),
            "last": float(r["last"]),
            "notes": int(r["notes"]),
            "rise": float(r["rise"]),
        }
        for g, r in last.iterrows()
    ]
    return {"groups": groups, "worst": str(worst) if worst is not None and last.loc[worst, "rise"] > 3 else None}


# ------------------------------------------------------------------ sliders & reading
SLIDER_LEN_TOP = 8  # slider path, whole circle diameters: the last step is "8 and longer"
SLIDER_SPEED_TOP = 16  # ball speed, whole circle diameters per second: the last step is "16 and faster"
SLIDER_MIN = 100  # sliders needed for the chart


def slider_cells(S: pd.DataFrame) -> pd.DataFrame:
    """Sliders counted by their length (``len_d``, circle diameters) and speed (``speed_d``, diameters per second), in
    whole steps: how many were played (``n``), missed at the head (``head``) and hit there but broken later
    (``broke``). Plain counts, not weighted by difficulty, so "5 of 68" is what it says; only the steps with sliders."""
    S = S[S["len_d"].notna() & S["speed_d"].notna()]
    head = ~S["head_hit"].astype(bool)
    cells = pd.DataFrame(
        {
            "length": np.minimum(np.floor(S["len_d"].to_numpy(float)), SLIDER_LEN_TOP).astype(int),
            "speed": np.minimum(np.floor(S["speed_d"].to_numpy(float)), SLIDER_SPEED_TOP).astype(int),
            "n": 1,
            "head": head.to_numpy(int),
            "broke": (S["broke"].fillna(False).astype(bool) & ~head).to_numpy(int),
        }
    )
    return cells.groupby(["length", "speed"], as_index=False).sum()


def slider_misses(p: Profile) -> pd.DataFrame | None:
    """:func:`slider_cells` of the profile's sliders. None with fewer than :data:`SLIDER_MIN` of them."""
    P = played(p)
    S = P[(P["kind"] == "slider") & P["slider_len"].notna()].copy()
    if len(S) < SLIDER_MIN:
        return None
    d = (2 * S["radius"]).replace(0, np.nan)
    S["len_d"] = S["slider_len"] / d
    S["speed_d"] = S["slider_vel_real"] * 1000 / d
    return slider_cells(S)


AR_MIN_NOTES = 200  # notes needed for the chart
AR_BIN_MIN = 100  # notes a bar needs


def hits_by_ar(p: Profile) -> pd.DataFrame:
    """300s / 100s / 50s / misses (% of the notes, weighted) per approach rate (with mods, in 0.5 steps)."""
    P = played(p)
    H = P[(P["kind"] != "spinner") & P["map_ar"].notna()].copy()
    cols = ["ar", "n", "plays", "300", "100", "50", "miss"]
    if len(H) < AR_MIN_NOTES:
        return pd.DataFrame(columns=cols)
    H["ar"] = np.floor(H["map_ar"].astype(float) * 2) / 2
    rows = []
    for ar, g in H.groupby("ar"):
        if len(g) < AR_BIN_MIN:
            continue
        w = g["w"].to_numpy(float)
        res = g["head_result"].where(g["head_hit"].astype(bool), 0)
        row = {"ar": float(ar), "n": int(len(g)), "plays": int(g["replay_key"].nunique())}
        for r, name in ((300, "300"), (100, "100"), (50, "50"), (0, "miss")):
            row[name] = float(np.average(res == r, weights=w)) * 100
        rows.append(row)
    return pd.DataFrame(rows, columns=cols)
