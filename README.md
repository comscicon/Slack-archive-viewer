# Archive viewer

A static page that shows a Slack export zip in a Slack-like interface. The zip is
opened inside the visitor's browser and is never uploaded. The page holds no
community data, so it is safe to host publicly.

## Use it

- **Share:** open the page, paste the Google Drive link to the zip, and send
  people the link it makes (`…/#file=<Drive file ID>`). Share the file itself as
  *Restricted* in Drive, with members as *Viewer*. Drive decides who can download it.
- **Read:** open that link, get the zip from Drive, and drop it on the page.

The layout follows Slack's current desktop and mobile apps:

- Channels with Messages, Files and Pins tabs, and a details window with members
- Threads, Files and Directories (people and channels) pages
- Search with tabs, From / In / Date filters, and Slack's modifiers: `from:@name`,
  `in:#channel`, `before:`, `after:`, `on:`, `has:link|reaction|thread|file|pin`,
  `"exact phrase"` and `-word`
- Links to single messages. Links to old Slack messages open the archived copy when
  there is one
- Light and dark modes, five color themes, and resizable panels
- Slack's keyboard shortcuts. Ctrl/Cmd + `/` lists them

It leaves out what an archive cannot do, such as posting, direct messages and unread
counts. Files show by name only, and custom emoji as `:name:`, because an export has
neither.

## Publish it

There is no build step.

1. Create an empty **public** repo. On its page, click **uploading an existing
   file**.
2. Drag in everything from *inside* the unzipped folder, not the zip and not the
   folder itself. Then click **Commit changes**. `index.html` should be at the top
   level of the repo.
3. In **Settings > Pages**, choose **Deploy from a branch**, then `main` and
   `/ (root)`, and click **Save**.
4. After a minute or two, the page is at `https://<owner>.github.io/<repo>/`.

One published page serves every community, because the link says which file to open.

Two things keep archives safe:

- **Publish no other sites from the same account or organization**, or give this
  one its own subdomain. All GitHub Pages sites of one owner share an address, so
  another site there could read a copy that a visitor saved in their browser.
- **Limit who can change this repo.** Its code sees every archive people open. Never
  put an archive zip in it, because the repo is public.

## The zip

The weekly archiver, kept in a separate private repo, makes it. Any other Slack-format export works too, from Slack
itself or from `slackdump convert -f export`. An optional `archive.json` next to
`channels.json` sets the title and the export date:

```json
{ "name": "Riverside Neighbors", "exported_at": "2026-12-27T06:00:00Z" }
```

Without it, the title is "Community archive" and the date comes from the zip's
own timestamps. After two months, the banner asks members to request a new export
(`STALE_MONTHS` in `js/app.js`).

The viewer ignores email addresses, phone numbers and direct messages, but they
stay in the zip if the export included them, and anyone who can download it can
read them.

## Privacy

No messages are stored unless a visitor ticks "Open it automatically next time".
Display choices, such as dark mode, are kept in the browser. The only outside
requests are for profile pictures on Slack's image servers. To stop those, remove
the `slack-edge.com` host from `img-src` in `index.html`; initials are shown instead.

## Develop

```sh
python3 -m http.server 8080    # then open http://localhost:8080
```

Includes [fflate](https://github.com/101arrowz/fflate) (MIT),
[emoji-data](https://github.com/iamcal/emoji-data) (MIT) and the
[Lato](https://www.latofonts.com) font (OFL). Not affiliated with Slack.
