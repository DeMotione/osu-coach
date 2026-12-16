import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import { MapPoolTable } from "../components/MapPoolTable";
import { MapPoolRoute } from "../components/MapPoolRoute";
import { MapPoolSuggestions, MapPoolTrain } from "../components/MapPoolTrain";
import { cx } from "../lib/cx";
import { skippedNote } from "../lib/mapPool";
import { poolStore, savedAs, usePoolState, type SavedPoolSummary } from "../lib/poolStore";
import { Alert, Button, Card, Dialog, Dropzone, IconArrowLeft, IconX, Input, Page } from "../shared";

const ACCEPT = ".osu,.osz";

/**
 * Map Pool Practice (map-pool-practice/SPEC.md): the player uploads a tournament map pool (or opens a saved one),
 * gives each map its slot, saves it, and trains on maps like its picks. View 1, the upload, shows while no pool is
 * open; views 3 and 4 configure it. What is open is kept across pages, reloads and restarts (lib/poolStore.ts).
 */
export default function MapPoolPracticePage() {
  const s = usePoolState();
  const { loaded, rows, skipped, reading, error, pools } = s;
  const [asking, setAsking] = useState<SavedPoolSummary | null>(null);
  const [dragging, setDragging] = useState<number | null>(null); // a table row on its way to the Map to Train box
  const view = useRef<HTMLDivElement>(null); // the columns and the suggestions: what the pink route is drawn over
  const drop = { accept: ACCEPT, onFiles: poolStore.read, onSkipped: poolStore.skip, busy: reading };
  const note = skippedNote(skipped);
  const problems = (
    <>
      {note && <SkippedNote title={note.title} text={note.text} />}
      {error && <Alert tone="bad">{error}</Alert>}
    </>
  );

  return (
    <Page title="Map Pool Practice" wide>
      {!loaded ? null : rows.length === 0 ? (
        <>
          <UploadView pools={pools} onOpen={(id) => void poolStore.open(id)} onRemove={setAsking}>
            <Dropzone
              size="large"
              {...drop}
              title={reading ? "Reading the maps…" : "Drop your map pool here"}
              help="Add all the .osu and .osz files of the pool at once."
              action="Choose files"
            />
          </UploadView>
          {problems}
          {asking && (
            <RemovePoolDialog
              pool={asking}
              onCancel={() => setAsking(null)}
              onRemove={() => {
                void poolStore.remove(asking.id);
                setAsking(null);
              }}
            />
          )}
        </>
      ) : (
        <>
          <Button className="pool-back" onClick={poolStore.empty}>
            <IconArrowLeft /> Back
          </Button>
          <div className="pool-view" ref={view}>
          <div className={cx("pool-columns", s.search?.status === "done" && "pool-columns--results")}>
          <div className="pool-config">
            <div className="pool-config__head">
              <h2 className="pool-config__title">1. Configure the Map Pool</h2>
              <p className="pool-config__text">Select the correct difficulty and the correct pick for each map.</p>
            </div>
            <Card title="Maps in this pool">
              <MapPoolTable
                rows={rows}
                onChange={poolStore.setRows}
                trainId={s.trainId}
                onTrain={poolStore.train}
                onDragRow={setDragging}
              />
            </Card>
            {problems}
            <Dropzone
              size="strip"
              {...drop}
              title={reading ? "Reading the maps…" : "Missing a map?"}
              help={reading ? undefined : "Drop more .osu or .osz files here."}
              action="Choose files"
            />
            <SaveBar name={s.poolName ?? ""} savedName={savedAs(s)} />
          </div>
          <MapPoolTrain
            row={rows.find((r) => r.id === s.trainId) ?? null}
            search={s.search}
            dragging={dragging !== null}
            onTrain={poolStore.train}
            onClear={poolStore.clearTrain}
            rates={s.rates}
            onRates={poolStore.setRates}
          />
          </div>
          {s.search?.status === "done" && (
            <div className="pool-suggestions">
              <MapPoolSuggestions row={rows.find((r) => r.id === s.trainId) ?? null} search={s.search} />
            </div>
          )}
          {s.search?.status === "done" && <MapPoolRoute viewRef={view} />}
          </div>
        </>
      )}
    </Page>
  );
}

function UploadView({ pools, onOpen, onRemove, children }: {
  pools: SavedPoolSummary[];
  onOpen: (id: string) => void;
  onRemove: (pool: SavedPoolSummary) => void;
  children: ReactNode;
}) {
  return (
    <div className="pool-upload">
      <Card title="Map Pools" className="pool-upload__pools">
        <div className="pool-upload__list">
          {pools.length === 0 ? (
            <p className="pool-upload__empty">No saved map pools yet.</p>
          ) : (
            <ul aria-label="Saved map pools">
              {pools.map((p) => (
                <li key={p.id}>
                  <button type="button" className="pool-upload__open" title={p.name} onClick={() => onOpen(p.id)}>
                    {p.name}
                  </button>
                  <Button variant="ghost" icon aria-label={`Remove ${p.name}`} onClick={() => onRemove(p)}>
                    <IconX />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      <Card title="Add your map pool" className="pool-upload__add">
        {children}
      </Card>
    </div>
  );
}

/** View 2: "Remove this map pool?" The focus starts on Cancel; Escape closes it without removing anything. */
function RemovePoolDialog({ pool, onCancel, onRemove }: { pool: SavedPoolSummary; onCancel: () => void; onRemove: () => void }) {
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => cancel.current?.focus(), []); // after the dialog opened (its effect runs first)
  return (
    <Dialog
      title="Remove this map pool?"
      className="pool-remove"
      closeButton={false}
      keepFocus
      onClose={onCancel}
      foot={
        <>
          <Button ref={cancel} onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onRemove}>
            Remove
          </Button>
        </>
      }
    >
      <p className="pool-remove__text">
        <strong>{pool.name}</strong> will be removed from your list. You can't undo this.
      </p>
    </Dialog>
  );
}

/**
 * Save Map Pool: the first press slides a name field out to the left and the button says "Save"; the second press (or
 * Enter) saves the pool under that name, and "Saved as {name}" shows until the pool changes. With no name nothing is
 * saved and the field says so; Escape closes it without saving.
 */
function SaveBar({ name: current, savedName }: { name: string; savedName: string | null }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(current);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (naming) field.current?.focus();
  }, [naming]);

  const close = () => {
    setNaming(false);
    setMissing(false);
  };
  const submit = async () => {
    if (!naming) {
      setName(current);
      setNaming(true);
      return;
    }
    if (!name.trim()) {
      setMissing(true);
      field.current?.focus();
      return;
    }
    setSaving(true);
    const ok = await poolStore.save(name);
    setSaving(false);
    if (ok) close();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") void submit();
    if (e.key === "Escape") close();
  };

  return (
    <div className="pool-save">
      {savedName && !naming && (
        <span className="pool-save__saved" role="status" title={savedName}>
          Saved as <strong>{savedName}</strong>
        </span>
      )}
      <div className={cx("pool-save__name", naming && "pool-save__name--open")}>
        <Input
          ref={field}
          type="text"
          maxLength={60}
          autoComplete="off"
          aria-label="Map pool name"
          aria-invalid={missing || undefined}
          className={cx(missing && "pool-save__input--missing")}
          placeholder={missing ? "Type a name first" : "Map pool name"}
          value={name}
          tabIndex={naming ? 0 : -1}
          onChange={(e) => {
            setName(e.target.value);
            setMissing(false);
          }}
          onKeyDown={onKeyDown}
        />
      </div>
      <Button variant="primary" size="lg" className="pool-save__button" aria-expanded={naming} disabled={saving} onClick={() => void submit()}>
        {naming ? "Save" : "Save Map Pool"}
      </Button>
    </div>
  );
}

/** "1 file skipped" and which: big, so a pool that lost a map doesn't go unnoticed. */
function SkippedNote({ title, text }: { title: string; text: string }) {
  return (
    <div className="pool-note" role="status">
      <strong className="pool-note__title">{title}</strong>
      <span className="pool-note__text">{text}</span>
    </div>
  );
}
