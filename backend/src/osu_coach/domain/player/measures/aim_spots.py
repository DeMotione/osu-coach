"""Where on the playfield a player misses clearly more than usual (#199): the hot spots of the Aim page's map.

Every counted note stays at its own position. Around each miss, the player's miss rate over the other notes within
about a circle's width (a Gaussian of :data:`SPOT_PX`, each note at its play's weight; the miss itself left out, or
every miss would look like a spot of its own) is compared with their average over all counted notes:

- ``ratio``: how many times the usual rate the spot is missed;
- ``z``: how sure it is more than the usual: the spot's misses against what the average predicts for that many notes,
  as a count's standard score that holds for few misses too (2·(√misses − √expected), on the effective counts of the
  weighted notes).

A miss is ``heat`` 0 unless :data:`MIN_NEARBY` other misses are close to it and its spot is both clearly worse
(from :data:`RATIO_FROM` to :data:`RATIO_FULL` times the usual) and surely so (``z`` from :data:`Z_FROM` to
:data:`Z_SURE`): misses at the usual rate, or a few lone ones, stay out of the picture, and more plays make a real spot
surer instead of filling the map.

The notes are counted on a raster of 1 osu!px; each miss is measured at its exact position.

The same measure tells which movements a player overaims or underaims (:func:`jump_spots`): each jump then stands at
where its note was from where the cursor started, and a "miss" is one whose click landed past (short of) the note.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

import numpy as np

PLAYFIELD_W, PLAYFIELD_H = 512, 384
SPOT_PX = 32.0  # osu!px: the σ of a spot, about a circle (36 osu!px in radius at CS 4)
RATIO_FROM, RATIO_FULL = 1.25, 2.5  # times the usual miss rate: no heat below, full heat from
Z_FROM, Z_SURE = 2.0, 3.5  # standard scores above the usual: no heat below, full heat from; chance alone (about
# 15 spots fit the playfield) reaches a faint pink at most, so a real weak spot shows early but only faintly
MIN_NEARBY = 2.0  # other misses (each by its closeness and its play's weight) around a hot one: lone misses never are
_CHUNK = 2048  # misses measured at once (bounds the memory: a few arrays of _CHUNK × the raster's width)


@dataclass(frozen=True, slots=True)
class HotSpots:
    """``average``: the weighted miss rate of all counted notes (NaN without any); per miss, in the order given:
    ``ratio`` (its spot's rate / the average), ``z`` and ``heat`` (0–1)."""

    average: float
    ratio: np.ndarray
    z: np.ndarray
    heat: np.ndarray


def _gauss(at: np.ndarray, size: int, sigma: float) -> np.ndarray:
    """exp(-d² / 2σ²) between each position of ``at`` and the centres of ``size`` pixels: (len(at), size)."""
    d = at[:, None] - (np.arange(size) + 0.5)[None, :]
    return np.exp(-0.5 * (d / sigma) ** 2)


def heat_of(ratio: np.ndarray, z: np.ndarray, nearby: np.ndarray) -> np.ndarray:
    """How hot a spot is drawn (0–1): how much worse than the usual, times how sure; 0 with too few misses nearby."""
    worse = np.clip((ratio - RATIO_FROM) / (RATIO_FULL - RATIO_FROM), 0.0, 1.0)
    sure = np.clip((z - Z_FROM) / (Z_SURE - Z_FROM), 0.0, 1.0)
    return np.nan_to_num(worse * sure) * (nearby >= MIN_NEARBY)


def hot_spots(x, y, w, missed, spot: float = SPOT_PX, size: tuple[int, int] = (PLAYFIELD_W, PLAYFIELD_H)) -> HotSpots:
    """The spots of the misses among the notes at ``x``, ``y`` (osu!px, within ``size``) of weight ``w``; ``missed``
    marks the misses."""
    width, height = size
    x, y, w = (np.asarray(v, dtype=float) for v in (x, y, w))
    missed = np.asarray(missed, dtype=bool)
    total = float(w.sum())
    empty = np.zeros(int(missed.sum()))
    if total <= 0:
        return HotSpots(math.nan, empty, empty, empty)
    average = float(w[missed].sum() / total)
    if not missed.any() or average >= 1.0:
        return HotSpots(average, empty + 1.0, empty, empty)
    row = np.clip(np.floor(y), 0, height - 1).astype(int)
    col = np.clip(np.floor(x), 0, width - 1).astype(int)

    def raster(v: np.ndarray) -> np.ndarray:
        r = np.zeros((height, width))
        np.add.at(r, (row, col), v)
        return r

    notes, misses, squares = raster(w), raster(np.where(missed, w, 0.0)), raster(w**2)
    mx, my = x[missed], y[missed]
    n, m, s2 = (np.empty(len(mx)) for _ in range(3))
    for a in range(0, len(mx), _CHUNK):
        b = a + _CHUNK
        gy, gx = _gauss(my[a:b], height, spot), _gauss(mx[a:b], width, spot)
        n[a:b] = ((gy @ notes) * gx).sum(axis=1)
        m[a:b] = ((gy @ misses) * gx).sum(axis=1)
        s2[a:b] = (((gy**2) @ squares) * gx**2).sum(axis=1)  # the variance's weights: (w·kernel)²
    # the miss itself out: its own share of the raster, by how far its pixel's centre is from it
    own = w[missed] * np.exp(-0.5 * (((mx - col[missed] - 0.5) ** 2 + (my - row[missed] - 0.5) ** 2) / spot**2))
    n, m, s2 = np.maximum(n - own, 0.0), np.maximum(m - own, 0.0), np.maximum(s2 - own**2, 0.0)
    ratio = np.where(n > 0, m / np.maximum(n, 1e-12) / average, 1.0)
    # weighted notes count as fewer: n² / Σ(w·kernel)² of them, the misses scaled alike
    scale = n / np.maximum(s2, 1e-12)
    z = 2.0 * (np.sqrt(m * scale) - np.sqrt(average * n * scale))
    return HotSpots(average, ratio, z, heat_of(ratio, z, m))


def jump_spots(dx, dy, w, missed) -> HotSpots:
    """:func:`hot_spots` of jumps by their movement ``dx``, ``dy`` (osu!px from where the cursor started): any two
    points of the playfield are at most its width and height apart, in either direction."""
    x, y = np.asarray(dx, dtype=float) + PLAYFIELD_W, np.asarray(dy, dtype=float) + PLAYFIELD_H
    return hot_spots(x, y, w, missed, size=(2 * PLAYFIELD_W, 2 * PLAYFIELD_H))


def landed(along, cross, dx, dy) -> tuple[np.ndarray, np.ndarray]:
    """Where clicks landed around their note as on the screen (x right, y down, in the unit of ``along``), from their
    error along the movement ``dx``, ``dy`` and across it (to its clockwise side)."""
    along, cross, dx, dy = (np.asarray(v, dtype=float) for v in (along, cross, dx, dy))
    length = np.maximum(np.hypot(dx, dy), 1e-9)
    ux, uy = dx / length, dy / length
    return along * ux - cross * uy, along * uy + cross * ux


def past_or_short(along, cross) -> tuple[np.ndarray, np.ndarray]:
    """Which clicks landed past the note (overaim) and which short of it (underaim), from their error along the jump
    and across it: more along it than across, or they landed beside it."""
    along, cross = np.asarray(along, dtype=float), np.asarray(cross, dtype=float)
    mostly = np.abs(along) >= np.abs(cross)
    return mostly & (along > 0), mostly & (along < 0)
