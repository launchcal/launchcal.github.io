import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CALENDAR_DESCRIPTION, CALENDARS } from './calendars.ts';
import { toEvent, type CalendarEvent } from './event.ts';
import { toIcs } from './ics.ts';
import type { Launch } from './launch.ts';
import { nextLaunches, PAGES, renderPage, renderSitemap } from './page.ts';

/** How many upcoming launches each `next*.json` carries, so the page can move on when one ends before the next build. */
const NEXT_COUNT = 5;

const launches = JSON.parse(await readFile('data/snapshot.json', 'utf8')) as Launch[];

const feeds = CALENDARS.map((calendar) => ({
  calendar,
  events: launches
    .filter(calendar.includes)
    .map(toEvent)
    .filter((event): event is CalendarEvent => event !== null),
}));
const all = feeds.find((feed) => feed.calendar.id === 'all')!.events;
if (all.length === 0) {
  throw new Error('No launch has a usable date; refusing to publish empty calendars');
}

await mkdir('site/cal', { recursive: true });
for (const { calendar, events } of feeds) {
  await writeFile(`site/cal/${calendar.id}.ics`, toIcs(calendar.name, CALENDAR_DESCRIPTION, events));
  console.log(`site/cal/${calendar.id}.ics: ${events.length} events`);
}

const flown = new Set(['Success', 'Failure', 'Partial Failure']);
const upcoming = launches
  .filter((launch) => !flown.has(launch.status) && Date.parse(launch.net) + 3_600_000 > Date.now())
  .sort((a, b) => Date.parse(a.net) - Date.parse(b.net) || a.name.localeCompare(b.name));
const template = await readFile('src/page.html', 'utf8');
const built = new Date();
for (const page of PAGES) {
  const { calendar, events } = feeds.find((feed) => feed.calendar.id === page.calendarId)!;
  const next = nextLaunches(events, built, NEXT_COUNT);
  const scheduled = upcoming.filter(calendar.includes);
  const file = join('site', page.path, 'index.html');
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, renderPage(template, CALENDARS, next[0], scheduled, page));
  await writeFile(`site/${page.feed}`, JSON.stringify(next) + '\n');
  console.log(`${file}: ${scheduled.length} scheduled, site/${page.feed}: ${next.length} upcoming`);
}
await writeFile('site/sitemap.xml', renderSitemap(built));
