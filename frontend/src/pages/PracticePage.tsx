import { useSearchParams } from "react-router";

import { Page, Tabs } from "../shared";
import { PlayGoal } from "./PlayGoalsPage";
import { PlaylistTab } from "./SkillsPage";

const TABS = [
  { value: "skill", label: "A skill" },
  { value: "fc", label: "FC a map" },
  { value: "farm", label: "Farm PP" },
  { value: "mod", label: "A mod" },
] as const;
type Tab = (typeof TABS)[number]["value"];

/** Practice: which maps do I play now? For a skill, or for one of the play goals. */
export default function PracticePage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = TABS.find((t) => t.value === params.get("tab"))?.value ?? "skill";
  const tabs = <Tabs tabs={[...TABS]} value={tab} onChange={(t) => setParams(t === "skill" ? {} : { tab: t })} />;
  return <Page title="Practice">{tab === "skill" ? <PlaylistTab tabs={tabs} /> : <PlayGoal key={tab} goal={tab} tabs={tabs} />}</Page>;
}
