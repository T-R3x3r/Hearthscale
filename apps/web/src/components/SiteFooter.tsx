/** hearthscale.com footer — the closing band; the design ships it empty. */
export function SiteFooter() {
  return (
    <footer style={{ borderTop: '1px solid var(--line)', background: 'var(--side)' }}>
      <div
        style={{
          maxWidth: 1280,
          margin: '0 auto',
          padding: '30px 32px',
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
        }}
      />
    </footer>
  );
}
