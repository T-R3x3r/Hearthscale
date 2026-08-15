import { PlanRow } from '@hearthscale/ui';

// One step of the agent's plan in the task panel: done steps struck through
// and dimmed, the running step highlighted, pending steps waiting in grey.

const panel: React.CSSProperties = {
  width: 300,
  display: 'flex',
  flexDirection: 'column',
  gap: 2,
};

/** Mid-task: ground covered, the current step lit, the rest queued. */
export function MidTask() {
  return (
    <div style={panel}>
      <PlanRow index={1} label="List the PDFs in ~/Documents/Contracts" state="done" />
      <PlanRow index={2} label="Read each contract's termination clause" state="done" />
      <PlanRow
        index={3}
        label="Draft the comparison table with one row per vendor and the notice period each clause names"
        state="running"
      />
      <PlanRow index={4} label="Write comparison.md next to the sources" state="pending" />
      <PlanRow index={5} label="Summarize the outliers in the reply" state="pending" />
    </div>
  );
}

/** Finished: every step checked, struck through, still on the record. */
export function Finished() {
  return (
    <div style={panel}>
      <PlanRow index={1} label="Find the June invoices" state="done" />
      <PlanRow index={2} label="Total them by client" state="done" />
      <PlanRow index={3} label="Write totals-june.csv" state="done" />
    </div>
  );
}
