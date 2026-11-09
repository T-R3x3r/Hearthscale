import { useLocale } from './locales.ts';

/** The missing page: the site's own, or, with `title`, what the address
 *  named and where such things are. */
export function NotFound({
  title,
  back,
}: {
  title?: string;
  back?: { href: string; label: string };
}) {
  const { m, to } = useLocale();
  return (
    <section className="site-wrap site-missing">
      <h1 className="site-h2">{title ?? m.missing.h1}</h1>
      <p className="site-body">{m.missing.body}</p>
      <a href={back?.href ?? to('/')} className="site-glass-link">
        {back?.label ?? m.missing.back}
      </a>
    </section>
  );
}
