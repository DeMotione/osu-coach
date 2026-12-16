import type { ReactNode } from "react";

import { MapPoolTable } from "../components/MapPoolTable";
import { skippedNote } from "../lib/mapPool";
import { poolStore, usePoolState } from "../lib/poolStore";
import { Alert, Button, Card, Dropzone, IconArrowLeft, Page } from "../shared";

const ACCEPT = ".osu,.osz";

/** A saved map pool, as the Map Pools list shows it. Saving comes in a later step (map-pool-practice/SPEC.md). */
interface SavedPool {
  id: string;
  name: string;
}

/**
 * Map Pool Practice (map-pool-practice/SPEC.md): the player uploads a tournament map pool, gives each map its slot and
 * trains on maps like its picks. View 1, the upload, shows while the pool is empty; views 3 and 4 configure it.
 */
export default function MapPoolPracticePage() {
  // kept while the app is open: another page and back opens the same view (lib/poolStore.ts)
  const { loaded, rows, skipped, reading, error } = usePoolState();
  const { setRows, empty } = poolStore;
  const pools: SavedPool[] = [];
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
          <UploadView pools={pools}>
            <Dropzone
              size="large"
              {...drop}
              title={reading ? "Reading the maps…" : "Drop your map pool here"}
              help="Add all the .osu and .osz files of the pool at once."
              action="Choose files"
            />
          </UploadView>
          {problems}
        </>
      ) : (
        <>
          <Button className="pool-back" onClick={empty}>
            <IconArrowLeft /> Back
          </Button>
          <div className="pool-config">
            <div className="pool-config__head">
              <h2 className="pool-config__title">1. Configure the Map Pool</h2>
              <p className="pool-config__text">Select the correct difficulty and the correct pick for each map.</p>
            </div>
            <Card title="Maps in this pool">
              <MapPoolTable rows={rows} onChange={setRows} />
            </Card>
            {problems}
            <Dropzone
              size="strip"
              {...drop}
              title={reading ? "Reading the maps…" : "Missing a map?"}
              help={reading ? undefined : "Drop more .osu or .osz files here."}
              action="Choose files"
            />
          </div>
        </>
      )}
    </Page>
  );
}

function UploadView({ pools, children }: { pools: SavedPool[]; children: ReactNode }) {
  return (
    <div className="pool-upload">
      <Card title="Map Pools" className="pool-upload__pools">
        <div className="pool-upload__list">
          {pools.length === 0 ? (
            <p className="pool-upload__empty">No saved map pools yet.</p>
          ) : (
            <ul>
              {pools.map((p) => (
                <li key={p.id} title={p.name}>
                  {p.name}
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

/** "1 file skipped" and which: big, so a pool that lost a map doesn't go unnoticed. */
function SkippedNote({ title, text }: { title: string; text: string }) {
  return (
    <div className="pool-note" role="status">
      <strong className="pool-note__title">{title}</strong>
      <span className="pool-note__text">{text}</span>
    </div>
  );
}
