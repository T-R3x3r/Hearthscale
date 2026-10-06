/** How a tab moves through its own history, so the pointer's back and
 *  forward buttons mean the same thing whatever tab is on screen: the web
 *  page of a view's tab walks its pages. */
export interface TabHistory {
  back?: () => void;
  forward?: () => void;
}
