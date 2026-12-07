# KAFEEN Planner

Keep your plans as plain-text notes and view them by **project**, **timeline**, **person** and **what's coming up**.

- Write notes the way you already do.
- A few light markers add status, dates, people, effort and reminders.
- `planner.py` turns them into views, in the terminal or a web page.

```
Fall Planning  Sep01--Dec19

@HDC
!- meet w. clients (KA)
- finish proposal (KA) (l) Oct24
	~- complete powerpoint (JS) (m) Oct20--23 *Oct19
		-- use Q3 numbers from Lisa's deck
	- send to board Oct24
~- annual report ~Q1
```

---

## Quick start

- Needs Python 3.8 or newer. Nothing else to install.
- Try it on the sample: `python planner.py example.kf`

```
python planner.py                     # paste your notes, then Ctrl-D (Mac/Linux) or Ctrl-Z, Enter (Windows)
python planner.py notes.txt           # read notes from a file
python planner.py notes.txt timeline  # show one view
python planner.py ./Projects week     # the views over all your projects
python planner.py --serve             # the web page on your Projects folder
python planner.py --serve notes.txt   # the web page on one file
python3 planner.py --serve --port 8765 --login   # example: a personal server behind nginx, with the password
```

---

## The web page

```
python planner.py --serve                   # http://localhost:8765, no password
python planner.py --serve notes.txt         # edit one file; Save writes back to it
python planner.py --serve --port 9000       # another port
python planner.py --serve --today Oct12     # pretend today is another day
```

- Opens your browser on `http://localhost:8765` (on a machine with no screen, it prints the address instead).
- Uses the `Projects` folder next to `planner.py` (see [Projects](#projects)).
- Saves by itself about a second after each change.
- With a file (`--serve notes.txt`):
  - **Save** (or Ctrl/⌘-S) writes back to it; nothing is saved until you do.
  - The header shows "Saved" or **• Unsaved · Save**.
  - If the file changed elsewhere, nothing is overwritten: you pick the disk version or yours.

### Password (optional)

No password by default. To turn one on:

```
python planner.py --set-password            # once: type it twice (any length)
python planner.py --serve --login           # this run asks for it
```

- Without `--login` there is no password, even if one is set. Use this for local copies.
- Logins last 30 days per browser. **Log out** is in the **⋯** menu.
- Run `--set-password` again to change it (logs everyone out).
- Stored as a salted hash in `.kafeen-login` next to `planner.py` (git ignores it).
- Only the web page is protected. Your project files stay plain text and are never encrypted.

### Using it from another computer

Pick one:

- **SSH tunnel (simplest, no password needed).** Run plain `--serve` on the server, then on your computer:
  ```
  ssh -L 8765:localhost:8765 you@the-server
  ```
  Open `http://localhost:8765`. Encrypted, and nothing new is opened on the network. Keep the same port on both ends, or add `--login`.
- **Behind nginx (or another proxy) with https.** Run `python3 planner.py --serve --login` and point the proxy at it. A sub-path works:
  ```
  location = /planner { return 301 /planner/; }
  location /planner/ { proxy_pass http://127.0.0.1:8765/; }
  ```
  Add `proxy_set_header Host $host` and `X-Forwarded-Proto $scheme`. The login is at `https://YOUR-SITE/planner/login`, and its cookie is sent over https only.
- **Straight on the network.** `python planner.py --serve --host 0.0.0.0 --login`, then open `http://THIS-MACHINES-ADDRESS:8765`.
  - Needs `--login`; it won't start without it.
  - Plain http: the password crosses the network unencrypted. Fine at home, not on a public or work network (work firewalls may flag it).

### Troubleshooting

- **The page opens but shows no projects (403 Forbidden).** Without `--login`, your projects are only sent to a browser at exactly `http://localhost:8765` (or `127.0.0.1:8765`). This stops other websites from reading your notes. Fix: use that address, or add `--login`.
- **A new machine shows no projects.** Your projects and password aren't in git. Copy your folders into `Projects/`, and run `--set-password` there if you want `--login`.
- **The page freezes or draws wrongly.** Open `http://localhost:8765/?debug=1`: an overlay lists each request's time and any error. Include it when you report the problem.

### Modes

| Mode | Shows |
|---|---|
| **Text** | Your text, editable, nothing interpreted. Tab indents, Shift-Tab outdents. |
| **Planner** | Your notes as tasks, with tabs for Projects, Timeline, People, Upcoming and **Planner** (see below). |
| **Markdown** | Your text rendered as markdown. |

### Editing tasks in Planner mode

Every change in the views edits only the bit of text it must, and **Undo** (in the message at the bottom) puts it back.

- **Status:** click a task's circle: open → in progress → done → open.
- **Title:** click it to edit the whole line (`finish proposal (KA) (l) Oct24`). Enter saves, Esc cancels.
- **Who / Date:** click the cell to change or clear it.
- **Effort:** click the cell and pick `XS`, `S`, `M`, `L`, `XL` or **None** (type `s`, `m`, `l`, `x` to jump).
- **Subtask:** click the **+** at the end of a row.
- **New task:** **+ Add task**, at the end of each project, under each person, and at the bottom of Timeline and Upcoming.
  - Tab to the **Who**, **Effort** and **Date** fields, or type `(KA) (m) Oct24` in the title.
  - Enter adds it and opens the form again; Esc stops.
  - **My initials** and **Default effort** in **⋯** fill themselves in.
- **Tab / Shift-Tab** moves title → Who → Effort → Date → next task, saving as you go.
- **Badges:** effort shows as a small purple badge (hover for points); a bell means a reminder; projects and people show their open points.
- **Italic dates** come from a parent or subtasks. Hover a `~Q1`-style date for its full range.

### Finding things

- **Period** (`‹ Oct 2026 › ▾`): **All dates**, **By month** or **By season** (Winter Jan-Apr, Summer May-Aug, Fall Sep-Dec).
  - **‹ ›** step; the date turns blue when you've moved away; click it to come back.
  - Projects, Timeline and People then show only tasks dated in that period. Upcoming always shows the next 14 days.
- **Search** tasks, notes and project names.
- **Filter** by person or project, or untick **Show done tasks**.
- A parent stays visible (faded) when one of its subtasks matches. **Clear filters** resets.
- **Folding** (Projects tab): click a heading, a project name, or the arrow beside a task. In People, click the initials. Folds are remembered; a search or filter opens everything.
- **Edit alongside** (in **⋯**): text and views side by side; clicking a task jumps to its line.
- **Today** (in **⋯**) works like `--today`.

### Look

- **Dark mode / Light mode** in **⋯** (follows your system until you choose).
- **Text size:** four sizes of **A**.
- **Font:** System, Rounded, Serif, Legible, Condensed or Monospace. The text editor stays fixed-width so tabs line up.
- Settings are remembered in the browser. The page only talks to the computer running `planner.py`.

---

## The rules

### Structure

| Write | Means |
|---|---|
| `Fall Planning` | **Heading.** Left edge, no marker. Can carry dates: `Fall Planning  Sep01--Dec19` |
| `@HDC` | **Project.** Everything below belongs to it until the next `@` or heading. |
| Tab | **One level deeper.** An indented task is a subtask. |

### Status (at the start of a line)

| Write | Means |
|---|---|
| `- task` | Open |
| `~- task` | In progress |
| `!- task` | Done |
| `(!)- task` | Notable: circled in purple (works in front of any status, like `(!)!- task`) |
| `-- note` | A note on the task above. Never a task. |

### Details (anywhere after the task text, any order)

| Write | Means |
|---|---|
| `(KA)` or `(KA, RT)` | Assignee(s), as initials |
| `(xs)` `(s)` `(m)` `(l)` `(xl)` | Effort: **1, 2, 3, 5 and 8 points** |
| `Oct24` | Due date |
| `Oct23--26` or `Oct23--Nov03` | Date range |
| `~Q1` `~T1` `~Nov` `~wk43` | Loose date: a quarter, trimester, month or week. `~T1` Winter (Jan-Apr), `~T2` Summer (May-Aug), `~T3` Fall (Sep-Dec) |
| `*Oct17` | Reminder |
| `*daily` `*weekdays` `*weekly Fri` `*weekly Mon, Wed, Fri` `*monthly 1st` | Repeating reminder (in `habits.kf`, how often a habit repeats) |
| `-- done Nov02 Nov03` | A habit's log: the days it was done |
| `>Oct14` `>wk45` `>Nov` `>T3` | Planned: when you mean to work on it (separate from the due date: `draft report Oct24 >Oct14`) |
| `^wk45` `^Nov` `^T3` `^yr` | Top priority for that week, month, trimester or year (the ☆). A task can have several |

### Good to know

- **`!`, `~` and `--` mean status only at the start of a line.** Later on, `~` is a loose date and `--` a date range.
- **Don't write years.** Up to about 3 months back counts as past (overdue); anything else is the coming year.
- **Dates flow both ways.** An undated subtask uses its parent's dates; a parent stretches to cover its subtasks. No dates anywhere → **Unscheduled**.
- **Assignees don't pass down.** A subtask with no initials is unassigned.
- **Effort is lowercase.** `(m)` is effort, `(M)` is initials. Only the first effort counts; `file(s)` is just text. Good order: `task (KA) (m) Oct24`.
- **Effort is per task.** Totals add each task's own points; parents and subtasks don't share.
- **Don't forget the dash.** A left-edge line without one becomes a heading.
- **Tabs or spaces.** If your editor turns tabs into spaces, use 4 per level.

---

## The Planner tab

- Plan by **Year**, **Season**, **Month** or **Week**. Columns are the next step down (a week's columns are Mon-Fri, then Sat/Sun together).
- **‹ ›** step; the date between them brings you back to now.
- **Right side:** what's planned this period, by project, with sizes and points done (`4/16 pts`). Below it, the **Backlog** of unplanned open tasks.
- **To plan:** drag a task onto a column, or click its **Plan** cell (works on a phone). Drag back to the backlog to unplan. This writes `>Oct14`, `>wk45`, `>Nov` or `>T3`, so you can also type it.
- **Click a planned task** for the plan list plus **Rename…** and **Size…**. Its size badge opens the size list directly.
- A day's plan also shows in its week, month and season.
- Done tasks stay crossed out where planned; unfinished ones go back to the backlog showing their old plan.
- **☆** makes a task a top priority for the period (`^wk45`, `^Nov`, `^T3`, `^yr`). Starred tasks come first.
- Columns or stars too far away (e.g. a past Winter) are greyed out, since notes have no years.
- **On the calendar** (top) lists the projects shown: **×** removes one, **+ Add project** puts it back.
- There is one Planner for all projects, first in the drawer. A project's **Backlog** always opens its own tasks, never the Planner.

---

## The views (terminal)

| View | Shows |
|---|---|
| `projects` | Every heading and project as a tree: done counts, effort, dates, notes, OVERDUE flags. |
| `timeline` | Open tasks on a 12-month bar chart from this month, plus Unscheduled. `<` ended earlier, `>` runs past the chart. |
| `people` | Open tasks by assignee, soonest first, with open points, plus `(unassigned)`. |
| `upcoming` | Overdue, in progress, then what's due and which reminders fire in the next 14 days. |
| `week` | This week's plan by day, planned tasks per project with points, and the unplanned backlog. |

- Done tasks appear only in `projects`.
- See another day with `--today`: `python planner.py notes.txt --today Nov01`.

---

## Projects

Your projects live in **`Projects/`** next to `planner.py`, one folder each. `--serve` finds it (and makes it if missing).

```
Projects/
  Example/              a sample project; delete it whenever you like
    backlog.kf          the project's planning notes
    quicknote.kf        a quick note
    habits.kf           repeating tasks
    notes/              notes pages (.kf, .txt or .md), in sections (sub-folders) if you like
    archive/2026.kf     finished tasks, by year
  HDC/ ...
  .trash/               anything you delete goes here
```

- Everything is plain text: open it anywhere, sync it with any folder-sync tool.
- Git ignores `Projects/` except `Example`, so your projects stay out of the repository. Copy them by hand to move machines.
- **+ New project** in the drawer makes a ready folder. A folder you add yourself works too.

**Import an existing notes file** (your file isn't changed):

```
python planner.py --import notes.txt           # one project, named after the file
python planner.py --import notes.txt --split   # one project per @ line
```

In the terminal, `python planner.py ./Projects` shows every project (write the `./`: a bare `Projects` means the Projects view).

### The drawer (click the KAFEEN logo)

- **All projects:** every backlog together, in the usual tabs. Edits go straight into each project's `backlog.kf`.
- **Planner:** all projects planned together (first in the drawer).
- **Per project:** **Quick note**, **Backlog**, **Notes**, **Habits**, **Archive**.
  - Backlog, Archive and Habits open in Planner mode; notes open in Text (`.md` in Markdown).
- **⋯** on a project, section or page: New page, New section, Rename, Delete. **Find a project** at the top.
- The header shows where you are (`HDC › Notes › Kickoff call`); click it to open the drawer. The last page reopens next time.

### Circle, archive, delete

Every task row ends in a faint **⋯**:

- **Circle in purple:** marks it notable (writes `(!)`).
- **Archive to 2026:** moves it and its subtasks, word for word, to `archive/2026.kf` under the same `@` group.
- **Delete:** removes it with its subtasks and notes (asks first if it has subtasks).
- **Archive done** (point at a project's heading): moves every finished task to the archive.
- **Undo** puts everything back. Archive pages show that year's dates.

### Habits

- Each project has a **Habits** page (`habits.kf`): `- stretch *daily`, `- gym (KA) *weekly Mon, Wed, Fri`, `- rent *monthly 1st`.
- Tick a day when you've done it (writes `-- done Nov02 Nov03`). Future days can't be ticked.
- **Every** changes how often; **+ Add habit** adds one; **‹ ›** steps through weeks.
- Habits show in the Planner too: per day on the Week level, as counts elsewhere.
- In January, it offers to archive last year's ticks. To retire a habit, mark it done or delete it.

---

## Files

| File | What it is |
|---|---|
| `planner.py` | The viewer and small local server: one file, standard library only |
| `web/index.html`, `web/app.css`, `web/app.js` | The web page |
| `example.kf` | Sample notes that use every rule |
| `Projects/` | Your projects; `Projects/Example` is a sample |
| `example/` | `example.kf` split into projects: a reference for the tests |
| `test_planner.py` | Tests: `python -m unittest` |
| `changelog.txt` | What changed in each version |
| `AGENTS.md` | The exact format spec and code map, for AI agents and anyone changing the code |
