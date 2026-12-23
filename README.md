# brianward-theme-staging (DukeNukemUI Redesign for Micro.blog)

The Staging blog's copy, for trying changes before they reach the live theme
(brianward-theme-live, from NSBrianWard/brianward-microblog-theme). Install it
on Staging only. Block files (`.dnblock`) aren't served from a theme's static
folder; host them elsewhere with CORS (`Access-Control-Allow-Origin`).

Exported from DukeNukemUI (File ▸ Export ▸ Micro.blog Theme…), version 1.0.416.
Export again to update it: DukeNukemUI raises the version in `plugin.json`
whenever something changed, which is how Micro.blog knows to update it.

## What's here

- `layouts/`: Hugo templates made from the project's pages. The home page is
  `index.html`, each post `_default/single.html`, each category
  `_default/term.html`, and the archive and photos pages Micro.blog's
  `list.archivehtml.html` and `list.photoshtml.html`. Shared blocks are
  partials in `partials/dnui/`. Other pages have their parts in
  `partials/dnui/pages/`, a layout in `dnui/` and a small page in
  `content/dnui/` giving its address; a page made in Micro.blog at the
  same address gets the same design (`page/single.html`).
- `static/`: the site's styles (`dnui/site.css`), the scripts its pages use,
  and the project's files (`assets/`).
- `plugin.json`: the plug-in's name and version. `theme.toml`: the same for
  Hugo.

The templates are written for Hugo 0.117.0 (Micro.blog ▸ Design ▸
Hugo version) and kept to what Hugo 0.91.0, Micro.blog's
default, can build too.

## Publishing it (by hand)

DukeNukemUI doesn't publish the theme. To use it:

1. Make a GitHub repository for this folder and push it (for example
   `git init`, `git add .`, `git commit`, then push to a new repository).
2. Try it on a test blog first. In Micro.blog, either install it as a
   plug-in from the repository (Plug-ins), or make a custom theme from it
   (Design ▸ Edit Custom Themes ▸ New Theme, giving the repository's
   address). Check Micro.blog's help for how plug-ins from your own
   repository are installed.
3. Pages: installed as a plug-in, the theme makes its pages itself (its
   `content/dnui` pages), so remove pages of the same address from
   Micro.blog's Pages. As a custom theme, Micro.blog doesn't use the
   theme's content: make each page in Micro.blog instead (Pages ▸ New
   Page, titled so its address matches, such as Projects for
   `/projects/`), and the theme gives it its design.
   A page whose words and rows come from Micro.blog (a Micro.blog Page
   in the project's data) has no page in the theme either way: make it
   in Micro.blog with the Markdown from the project, and edit it there.
   The theme reads its words and its first table as the blog builds,
   so a change to it needs no new export.
4. Later exports raise the version; push them and Micro.blog updates the
   plug-in.

## Not carried over

- /projects/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Projects data.
- /music/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Music data.
- /favorites/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Favorites data.
- /links/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Links data.
- /blogroll/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Blogroll data.
- /social/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Social data.
- /colophon/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Colophon data.
- /sitemap/ shows the page there on Micro.blog: make it in Micro.blog (Pages), with the Markdown from the project's Site Map data.
