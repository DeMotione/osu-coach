import { ButtonLink, Card, EmptyState, Page } from "../shared";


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
