<div align="center">

# Atlas

**A documentation theme for [in1s](https://in1s.com) websites.**

Grouped sidebar · Markdown pages · search on every page · changelog · light and dark · three styles

[Live demo](https://docs.in1s.com) · [Install](#install) · [Theme docs](https://docs.in1s.com/docs/theme-development) · [Changelog](CHANGELOG.md)

[![License: MIT](https://img.shields.io/badge/license-MIT-black.svg)](LICENSE)
[![Built for in1s](https://img.shields.io/badge/built%20for-in1s-ff8fe3.svg)](https://in1s.com)
[![Liquid](https://img.shields.io/badge/Liquid-theme-black.svg)](https://docs.in1s.com/docs/theme-structure)

<br>

<img src=".github/images/hero.webp" alt="An Atlas documentation page in the Canvas style, in light and dark mode: the grouped sidebar, the page with a callout and steps, and the contents that follow the reader" width="100%">

</div>

<br>

Atlas turns an in1s website into a documentation site. Write each page in Markdown, group the pages in the sidebar,
and Atlas does the rest: on-page contents, breadcrumbs, previous and next links, search with a keyboard shortcut, a
changelog, page feedback, and a print layout. It runs **[docs.in1s.com](https://docs.in1s.com)**, the in1s help
centre.

## Features

**Writing**
- Pages written in Markdown: headings, tables, footnotes, and images with zoom
- Callouts (`> [!NOTE]`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`), steps, cards, and reference lists
- Code blocks with syntax highlighting, a copy button, line highlights, diffs, file trees, and tabs that stay in sync
  across the page
- Optional diagrams with Mermaid

**Reading**
- A grouped, collapsible sidebar from a menu you edit in the panel
- "On this page" contents that follow the reader, plus breadcrumbs and previous and next links
- Search on every page, opened with <kbd>Ctrl</kbd>/<kbd>⌘</kbd> + <kbd>K</kbd>, with results grouped by section
- A **Copy page** menu: copy the page as Markdown, copy it wrapped for an LLM prompt, copy the link, or print
- "Was this page helpful?" feedback, stored as form submissions
- Light and dark modes that follow the visitor's choice, and a print layout

**Site**
- A landing page with a hero, figures that count up, live feature tabs, cards, an FAQ and a call to action
- A changelog with releases tagged by kind of change
- Multi-language: each language has its own address, and right-to-left languages are supported
- SEO: titles, descriptions, share images and structured data (breadcrumbs, FAQ) on every page
- Accessible: landmarks, visible focus, keyboard-friendly search and drawer, and reduced motion respected

## Styles

Atlas ships three styles. Pick one when you add the theme, or switch it later in the theme editor.

| Atlas | Canvas | Midnight |
|:---:|:---:|:---:|
| <img src=".github/images/style-atlas.webp" alt="The Atlas style: white pages, slate greys and an indigo accent" width="100%"> | <img src=".github/images/style-canvas.webp" alt="The Canvas style: black ink on white panels with a pink highlight" width="100%"> | <img src=".github/images/style-midnight.webp" alt="The Midnight style: graphite surfaces with an amber accent" width="100%"> |
| Clean and neutral: slate greys, an indigo accent, Inter and JetBrains Mono. Light by default. | Black ink on white panels, a pink highlight, black pill buttons, Outfit. Light by default. | Graphite surfaces, warm off-white text, an amber accent, IBM Plex. Dark by default. |

<img src=".github/images/search-and-mobile.webp" alt="Left: the search overlay, opened with Ctrl+K, with results grouped by sidebar section. Right: a documentation page on a phone in dark mode, with its contents in a disclosure." width="100%">

## Install

**From the in1s theme library (recommended).** In your website's panel, open **Themes**, add **Atlas** from the
library, and choose a style. A theme from the library gets updates from in1s, and your own edits are kept.

**From this repository.** Download the ZIP (**Code → Download ZIP**, or the ZIP of a
[release](https://github.com/in1s-com/atlas/releases)), then in your panel open **Themes**, click **Import theme**
and pick the file. The download holds only the theme's folders, so it imports as it is. See
[Manage themes](https://docs.in1s.com/docs/manage-themes).

**With an AI agent.** Connect the [in1s MCP server](https://docs.in1s.com/docs/ai-tools) and add the
[in1s skills](https://github.com/in1s-com/skills) (`npx skills add in1s-com/skills`). Your agent can install
Atlas, write pages and adjust the theme for you.

## Writing pages

Docs are entries of the **Docs** data list, so each page has a title, a description, a group and a Markdown body.
The sidebar is the **Docs sidebar** menu. The **Changelog** list holds the releases. The sample content that comes
with the theme shows every component in use, so start by editing it.

````markdown
> [!TIP]
> Press Ctrl+K anywhere to search.

```js title="config.js" {2}
export default {
  site: 'docs',
}
```
````

## What's inside

```
layout/        theme.liquid, password.liquid
sections/      the header, the footer, the doc page, the landing sections, search and the changelog
snippets/      the sidebar, search overlay, form fields, icons, SEO tags and structured data
templates/     the page types: home, doc entry, list, search, 404, contact
assets/        atlas.css, atlas-doc.css, atlas-site.css and their scripts; highlight.js; LICENSE.txt
config/        theme settings and the three styles
locales/       English text and the theme editor's labels
data-lists/    Docs, Changelog and Pages, with their sample entries
link-lists/    the header, footer, sidebar and popular-pages menus
forms/         the contact and page-feedback forms
```

Atlas is a Liquid theme in the in1s theme format, which follows Shopify's Online Store 2.0 layout (JSON templates,
sections, blocks, and settings with presets). Start with [Theme structure](https://docs.in1s.com/docs/theme-structure),
then [Liquid objects](https://docs.in1s.com/docs/liquid-objects), [tags](https://docs.in1s.com/docs/liquid-tags) and
[filters](https://docs.in1s.com/docs/liquid-filters).

## Customising

- **Theme editor:** colours, fonts, corner radius, the default mode, the header and footer, and every section's text.
  Nothing needs code.
- **Code:** edit the files in the panel's theme code editor, or import a changed copy of this repository. Keep the `in1s_attributes` on each
  section's root element so the editor can still select it.
- **Your own style:** copy one of the presets in `config/settings_data.json`, rename it, and change its colours.

## Contributing

Atlas is developed inside the in1s platform and published here with each release, so this repository is a mirror.
Bug reports and ideas are welcome in [Issues](https://github.com/in1s-com/atlas/issues). Pull requests are read
and credited, and a change we accept is applied upstream, then arrives here with the next release.

## License

The theme is [MIT](LICENSE) licensed, © 2026 Evolution Key for Information Technology Inc. (in1s). Atlas bundles
[highlight.js](https://highlightjs.org) (BSD-3-Clause) and can load [Mermaid](https://mermaid.js.org) (MIT); see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Both licences also ship inside the theme as `assets/LICENSE.txt`,
so they travel with every download.

<div align="center">
<br>
<sub>Made by <a href="https://in1s.com">in1s</a> · build a website from one sentence</sub>
</div>
