/// <reference types="vite/types/importMeta.d.ts" />
import { ChevronRightGlyph, DocsMarkdown } from '@hearthscale/ui';
import { parseFrontMatter } from '@hearthscale/ui/docs';
import { Day } from './Day.tsx';

/** The Markdown files under `blog/`, by their paths. */
const FILES = import.meta.glob<string>('../blog/*.md', {
  eager: true,
  query: '?raw',
  import: 'default',
});

export interface Post {
  slug: string;
  /** The post's address on the site. */
  path: string;
  title: string;
  description: string;
  /** The day it was published, as an ISO date. */
  date: string;
  /** The day its content last changed, as an ISO date. */
  updated?: string;
  /** The posts that it sends its reader on to, by their slugs. */
  guides: string[];
  body: string;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The posts, the newest first. */
export const posts: Post[] = Object.entries(FILES)
  .map(([file, source]) => {
    const { data, body } = parseFrontMatter(source);
    const slug = file.slice(file.lastIndexOf('/') + 1, -'.md'.length);
    if (!data.title || !data.description || !data.guides || !ISO_DAY.test(data.date ?? '')) {
      throw new Error(`blog: ${file} needs a title, a description, a date and guides`);
    }
    if (data.updated !== undefined && !ISO_DAY.test(data.updated)) {
      throw new Error(`blog: ${file} has an update day that is no date`);
    }
    return {
      slug,
      path: `/blog/${slug}`,
      title: data.title,
      description: data.description,
      date: data.date as string,
      updated: data.updated,
      guides: data.guides.split(',').map((guide) => guide.trim()),
      body,
    };
  })
  .sort((a, b) => b.date.localeCompare(a.date));

/** The post at an address. */
export function postAt(pathname: string): Post | undefined {
  const clean = pathname.replace(/\/+$/, '');
  return posts.find((post) => post.path === clean);
}

/** The posts a page sends its reader on to, by their slugs, as glass cards
 *  with each post's title and description. */
export function Guides({ title = 'Guides', slugs }: { title?: string; slugs: readonly string[] }) {
  const guides = slugs.map((slug) => {
    const post = posts.find((candidate) => candidate.slug === slug);
    if (!post) throw new Error(`blog: no post at blog/${slug}.md`);
    return post;
  });
  return (
    <section className="site-wrap site-guides site-reveal">
      <h2 className="site-section-title site-reveal-item">{title}</h2>
      <div className="site-guides-list">
        {guides.map(({ slug, path, title: name, description }, index) => (
          <article
            key={slug}
            className="site-guide site-glass site-reveal-item"
            style={{ '--delay': `${0.1 * index}s` } as React.CSSProperties}
          >
            <h3 className="site-guide-title">
              <a href={path}>{name}</a>
            </h3>
            <p className="site-body">{description}</p>
          </article>
        ))}
      </div>
    </section>
  );
}

/** The three newest posts as glass cards. */
export function NewestGuides() {
  return <Guides slugs={posts.slice(0, 3).map(({ slug }) => slug)} />;
}

/** The list of posts at `/blog`, or one post at its own address. */
export function Blog({ path }: { path: string }) {
  const post = postAt(path);
  if (post) {
    return (
      <>
        <article className="site-wrap site-log site-post">
          <nav className="site-post-path" aria-label="Path">
            <a href="/blog">Blog</a>
            <ChevronRightGlyph size={14} />
            <span>{post.title}</span>
          </nav>
          <h1 className="site-tier-title">{post.title}</h1>
          <p className="site-post-date">
            <Day date={post.date} />
            {post.updated && (
              <>
                , updated <Day date={post.updated} />
              </>
            )}
          </p>
          <DocsMarkdown source={post.body} />
        </article>
        <Guides title="More guides" slugs={post.guides} />
      </>
    );
  }
  return (
    <div className="site-wrap site-log">
      <div className="site-log-top">
        <h1 className="site-tier-title">Blog</h1>
        <a href="/changelog">Looking for the changelog?</a>
      </div>
      {posts.length === 0 && <p className="site-log-none">No posts yet.</p>}
      {posts.map(({ slug, path: address, title, description, date }) => (
        <section key={slug} className="site-log-entry">
          <div className="site-log-head">
            <h2>
              <a href={address}>{title}</a>
            </h2>
            <Day date={date} />
          </div>
          <p>{description}</p>
        </section>
      ))}
    </div>
  );
}
