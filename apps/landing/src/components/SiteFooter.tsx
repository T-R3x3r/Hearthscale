/**
 * hearthscale.com footer. Deliberately empty: the band reserves the closing
 * strip of every marketing page until footer content exists, so pages already
 * end on the same edge it will occupy.
 */
export function SiteFooter() {
  return (
    <footer style={{ borderTop: '1px solid var(--line)', background: 'var(--glass)' }}>
      <div style={{ padding: '30px 32px' }} />
    </footer>
  );
}
