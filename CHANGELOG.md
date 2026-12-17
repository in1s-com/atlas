# Changelog

Atlas follows [Semantic Versioning](https://semver.org). Each version is published from the in1s platform, where the
theme is developed.

## 1.9.2 - 2026-12-18

- A booking form never offers somebody who does none of the services: they are greyed out before a service is
  chosen too, as the server would refuse them.
- Each style has a sketch in `previews/`: its home page as plain shapes, for choosing a look.

## 1.9.1 - 2026-12-16

- The notes of 1.9.0 are complete: the form groups are named, and what a site that already exists gets.

## 1.9.0 - 2026-12-16

- A new site starts with a Privacy Policy and a Terms of Service page, each with starting text to replace, and the footer
  menu links to About, Contact, Privacy and Terms. A site that already exists gets the two pages with its next theme
  update, published, so replace their text or remove them; its menus stay as they are.
- Radio button and checkbox groups are fieldsets, so an AI agent in the browser is told what each group asks.
- A long name in a heading wraps instead of widening the page on a phone.
- The page vote shows no empty space when its form asks for a captcha.
- On a phone the two links of the "built with" line wrap without a dot left at the end of the line.

## 1.8.0 - 2026-12-14

- When a form's reCAPTCHA v3 check runs for an AI agent in the browser (WebMCP), the agent hears that the form was sent,
  instead of a failure for a form that went through.
- Repeater fields' labels are tied to their inputs, and stay tied when rows are added or removed.

## 1.7.2 - 2026-12-12

- A full form that takes payment and keeps a waiting list says so before it is sent: the visitor joins the list and pays
  nothing now. The sentence is in the translations, `forms.payment.waiting`.
- A form's total is asked again when a day or a time changes too.

## 1.7.1 - 2026-12-12

- A form with an amount of money shows its total before it is sent, and again after each change. A form that takes payment
  says that the visitor pays on the next page.

## 1.7.0 - 2026-12-12

- On a phone a table's rows read as records: the first cell is the title and every other cell sits under its column's
  heading, so no column is cut off. Assistive technology still meets a table.
- A table's first column wraps, so one long name no longer squeezes the other columns. A table whose headings are all
  empty shows no heading row.
- The contents rail never scrolls sideways: a long name wraps, after an underscore where it has one. On a page with
  third-level headings alone they are not indented.
- An argument's explanation in a parameter list may hold lists and code blocks, spaced as in the page's text.
- A name in a heading is set in the mono face without the chip behind it.

## 1.6.3 - 2026-12-12

- A phone number beside a booking form reads left to right on a right-to-left page.
- The theme no longer lists the website type `portfolio`.

## 1.6.2 - 2026-12-11

- A choice from a list of entries (a timetable's sessions) shows the places left of each entry and marks a full one, as a
  dropdown's options do.

## 1.6.1 - 2026-12-11

- A form that shows free days offers, to a visitor without scripts, links to the next 14 days, each showing that day's places.
  A link carries the day alone, never an answer the visitor typed.

## 1.6.0 - 2026-12-11

- The theme states the website type it is made for (`documentation`), so the Create website wizard lists it for a docs site.
- The theme lists its quick settings (`quick_settings`: the logo), which the wizard asks for when a website is created.

## 1.5.0 - 2026-12-09

- A booking that takes as long as what is chosen (a service) lists its times once that choice is made, and a visitor can leave
  the person to the form ("No preference") where the form allows it. People who do not do the chosen service cannot be chosen.

## 1.4.0 - 2026-12-08

- Forms show what can be booked: the free days under a date, the times of the chosen day, choices that are full, and a person
  or place to choose, for a form whose limit or opening hours use them. Only a page with such a form loads its style and script;
  every other form is unchanged.
- A form that could not be sent shows an amount of money with its currency.
- The text of a calculated field shows accented letters as they are.

## 1.3.1 - 2026-12-05

- A heading whose text setting is cleared renders no empty element.

## 1.3.0 - 2026-12-04

- The theme marks the records it shows, so the in1s theme editor can say where their content is edited: each entry
  ({{ entry.in1s_attributes }}), a list page's heading ({{ data_list.in1s_attributes }}), a page's heading
  ({{ route.in1s_attributes }}) and the site's name and contact text ({{ site.in1s_attributes }}). The attributes
  print nothing for visitors, so a visitor's page is unchanged.

## 1.2.2 - 2026-11-29

- The page-feedback form does not email the site's team on every answer (`"email_team": false` in
  `forms/page-feedback.json`); a site can still turn it on.

## 1.2.1 - 2026-11-29

- The on-page contents no longer stop working when a heading's id is `constructor`, `toString` or another built-in
  object name.
- The search overlay closes on a click outside it with the native `closedby="any"`; browsers without it keep the
  script that does the same.

## 1.2.0 - 2026-11-29

- Each docs page's Markdown copy, at its address plus `.md`, is the page's own Markdown as written: the title, the
  summary, then the body (`templates/entry.docs.md.liquid`).

## 1.1.0 - 2026-11-28

- Easier reading: running text is near-black instead of grey, callouts use the body size, and a page's summary is
  closed by a rule instead of a blank band.
- Tables wrap long descriptions instead of cutting them off; a table scrolls on its own only below 34rem.
- The footer's "built with" line takes a second link, used here for the theme's source on GitHub.

## 1.0.0 - 2026-11-28

The first public release, the same theme that runs [docs.in1s.com](https://docs.in1s.com).

- Documentation pages in Markdown: callouts, steps, cards, code blocks with tabs, highlights, diffs and file trees,
  optional Mermaid diagrams.
- A grouped sidebar, on-page contents, breadcrumbs, previous and next links, and a Copy page menu.
- Search on every page with Ctrl/⌘ + K, a search page, a changelog, page feedback and a print layout.
- A landing page with a hero, figures, feature tabs, cards, an FAQ and a call to action.
- Three styles (Atlas, Canvas, Midnight), each with a light and a dark mode.
- An optional GitHub link in the header, from the GitHub address in Theme settings → Social media.
