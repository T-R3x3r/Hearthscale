/**
 * The Schedules app's page: the main view lists every schedule, and the
 * `schedule` panel reads or makes one, an instance per schedule id. Both
 * are React on the design system, mounted into the slot the realm hands
 * over and unmounted when it takes it back.
 */
import { createRoot } from 'react-dom/client';
import type { AppClient } from '@hearthscale/app';
import { Backend } from './client.ts';
import { Detail } from './Detail.tsx';
import { List } from './List.tsx';
import './ui.css';

export default function activate(client: AppClient) {
  const backend = new Backend(client);
  client.view((element) => {
    const root = createRoot(element);
    root.render(<List backend={backend} client={client} />);
    return () => root.unmount();
  });
  client.panel('schedule', (element, slot) => {
    const root = createRoot(element);
    root.render(
      <Detail backend={backend} client={client} {...(slot.key && { scheduleId: slot.key })} />,
    );
    return () => root.unmount();
  });
}
