/** An OS notification the shell asks for: a click opens `session`, or the
 *  settings page of the app `app` names; with `whileHidden`, it shows only
 *  while no window of the client shows. */
export interface Notice {
  title: string;
  body: string;
  session?: string;
  app?: string;
  whileHidden?: boolean;
}
