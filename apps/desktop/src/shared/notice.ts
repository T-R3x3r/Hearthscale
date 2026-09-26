/** An OS notification the shell asks for: a click opens `session`; with
 *  `whileHidden`, it shows only while no window of the client shows. */
export interface Notice {
  title: string;
  body: string;
  session?: string;
  whileHidden?: boolean;
}
