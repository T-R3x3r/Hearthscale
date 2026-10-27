/** An OS notification the shell asks for: a click opens `session`, the
 *  settings page of the app `app` names, or the place in an app `open`
 *  names; with `whileHidden`, it shows only while no window of the client
 *  shows. A button opens its `url`, or else calls the app through the
 *  platform's `notice`. */
export interface Notice {
  title: string;
  body: string;
  session?: string;
  app?: string;
  open?: { app: string; surface: string; path?: string };
  buttons?: { title: string; url?: string }[];
  notice?: string;
  whileHidden?: boolean;
}
