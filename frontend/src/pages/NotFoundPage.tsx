
import { EmptyState } from "../components/states";
import { ButtonLink, Card, Page } from "../components/ui";

export default function NotFoundPage() {
  return (
    <Page title="Page not found">
      <Card>
        <EmptyState
          title="There is no page here"
          action={
            <ButtonLink variant="primary" to="/replays">
              Go to Replays
            </ButtonLink>
          }
        />
      </Card>
    </Page>
  );
}
