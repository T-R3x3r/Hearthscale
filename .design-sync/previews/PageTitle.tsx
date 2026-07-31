import { PageTitle } from '@hearthscale/ui';

export function WithLead() {
  return (
    <div style={{ maxWidth: 620 }}>
      <PageTitle lead="Machines running the Hearthscale client. Models on these answer your chats.">
        Your devices
      </PageTitle>
    </div>
  );
}

export function TitleOnly() {
  return (
    <div style={{ maxWidth: 620 }}>
      <PageTitle>Pair a device</PageTitle>
    </div>
  );
}

/** The chat surface's opening question: bigger, centred, no lead. */
export function Hero() {
  return (
    <div style={{ maxWidth: 620 }}>
      <PageTitle hero>What are you working on?</PageTitle>
    </div>
  );
}
