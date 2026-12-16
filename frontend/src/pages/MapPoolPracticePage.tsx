import { useState } from "react";

import { Button, Card, Dropzone, IconArrowLeft, Page } from "../shared";

/** A saved map pool, as the Map Pools list shows it. Saving comes in a later step (map-pool-practice/SPEC.md). */
interface SavedPool {
  id: string;
  name: string;
}

/**
 * Map Pool Practice (map-pool-practice/SPEC.md): the player uploads a tournament map pool and trains on maps like its
 * picks. View 1, the upload, shows until files are added; the pool's views come in the next steps.
 */
export default function MapPoolPracticePage() {
  const [files, setFiles] = useState<File[] | null>(null);
  const pools: SavedPool[] = [];

  return (
    <Page title="Map Pool Practice" wide>
      {files === null ? <UploadView pools={pools} onFiles={setFiles} /> : <PoolView onBack={() => setFiles(null)} />}
    </Page>
  );
}

/** Views 3 to 6: the pool. For now only its Back button, which returns to the upload. */
function PoolView({ onBack }: { onBack: () => void }) {
  return (
    <Button className="pool-back" onClick={onBack}>
      <IconArrowLeft /> Back
    </Button>
  );
}

function UploadView({ pools, onFiles }: { pools: SavedPool[]; onFiles: (files: File[]) => void }) {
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
        <Dropzone
          large
          accept=".osu,.osz"
          onFiles={onFiles}
          title="Drop your map pool here"
          help="Add all the .osu and .osz files of the pool at once."
          action="Choose files"
        />
      </Card>
    </div>
  );
}
