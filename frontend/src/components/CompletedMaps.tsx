import { useId, useState } from "react";

import type { Schemas } from "../api/client";
import { fmt, int, mapName } from "../lib/format";
import { dayTime } from "../lib/planPlays";
import { MapLinks, MapName } from "./MapTable";
import { Button, DataTable, IconChevronRight } from "../shared";

type Completed = Schemas["CompletedMap"];

/** The pool maps the player has finished, last finished first, behind a button: where a playlist's checked maps go once
 * it is made again, so the same map isn't played twice. */
export function CompletedMaps({ maps }: { maps: Completed[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="completed-maps">
      <Button aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {int(maps.length)} completed {maps.length === 1 ? "map" : "maps"} <IconChevronRight className="turns" />
      </Button>
      {open && (
        <div id={id} className="completed-maps__table">
          <DataTable
            label="Completed maps"
            rows={maps}
            rowKey={(m) => m.md5}
            maxHeight={330}
            colgroup
            columns={[
              { key: "map", header: "Map", cell: (m) => <MapName map={m} />, value: (m) => mapName(m) },
              { key: "sr", header: "SR", cell: (m) => fmt(m.stars, 2), value: (m) => m.stars, align: "center" },
              { key: "played", header: "Finished", cell: (m) => dayTime(m.played_at), value: (m) => m.played_at, align: "right" },
              { key: "link", header: "", value: () => null, align: "right", cell: (m) => <MapLinks map={m} /> },
            ]}
          />
        </div>
      )}
    </div>
  );
}
