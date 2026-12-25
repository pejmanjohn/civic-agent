/* Puts the parts of a page into its template: /_place for a place and /_answer for an answer. Each element marked
   data-place="x" gets the part x, and goes away when that part is empty. The parts are finished HTML from the site's code. */

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");

export type Parts = { title: string; description: string; ground: string; [part: string]: string };

export function fill(
  template: Response,
  parts: Parts,
  /** `hidden` keeps the page out of search engines. */
  page: { url: string; picture: string; status: number; cache: string; hidden?: boolean },
) {
  const { title, description, ground } = parts;
  const canonical = '<link rel="canonical" href="' + escape(page.url) + '">';
  const html = new HTMLRewriter()
    .on('body[class="night"]', {
      element(e) {
        if (ground) e.setAttribute("class", ground);
        else e.removeAttribute("class");
      },
    })
    .on("title", {
      element(e) {
        e.setInnerContent(title + " | civic.sh");
      },
    })
    .on('meta[name="robots"][content="noindex"]', {
      element(e) {
        if (page.hidden) e.after(canonical, { html: true });
        else e.replace(canonical, { html: true });
      },
    })
    .on('link[rel="canonical"]', {
      element(e) {
        e.setAttribute("href", page.url);
      },
    })
    .on("[data-place]", {
      element(e) {
        const part = e.getAttribute("data-place")!;
        if (part === "squares-section" && !parts.squares) e.remove();
        if (!Object.hasOwn(parts, part)) return;
        if (!parts[part]) e.remove();
        else e.setInnerContent(parts[part], { html: true });
      },
    });
  for (const [selector, value] of [
    ['meta[property="og:title"],meta[name="twitter:title"]', title],
    [
      'meta[property="og:description"],meta[name="description"],meta[name="twitter:description"]',
      description,
    ],
    ['meta[property="og:url"]', page.url],
    ['meta[property="og:image"]', page.picture],
    ['meta[property="og:image:alt"]', description],
  ])
    html.on(selector, {
      element(e) {
        e.setAttribute("content", value);
      },
    });
  const headers = new Headers(template.headers);
  for (const key of ["etag", "last-modified", "content-length", "content-encoding"]) headers.delete(key);
  headers.set("Cache-Control", page.cache);
  return html.transform(new Response(template.body, { headers, status: page.status }));
}
