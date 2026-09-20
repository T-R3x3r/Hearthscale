/** The missing page: the site's own, or, with `what`, what the address
 *  named and where such things are. */
export function NotFound({
  what,
  back,
}: {
  what?: string;
  back?: { href: string; label: string };
}) {
  return (
    <section className="site-wrap site-missing">
      <h1 className="site-h2">{what ? `There is no ${what}.` : 'Page not found.'}</h1>
      <p className="site-body">There is nothing at this address.</p>
      <a href={back?.href ?? '/'} className="site-glass-link">
        {back?.label ?? 'Back to the front page'}
      </a>
    </section>
  );
}
