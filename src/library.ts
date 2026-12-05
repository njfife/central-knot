// Central Knot's library: the model every kind of item follows. Pure: no files, no DOM. Skills (skills.ts), MCP servers
// (servers.ts) and agents (agents.ts) use it. A kind is carried by the pass in librarypass.ts, whose `Kind` is the contract a kind implements; this file is only the model.
//
// Central Knot holds each item itself, with its versions. A harness (Claude Code, Codex, …) is not where an item lives: it is
// somewhere an item is applied. Six ideas describe an item (what the pass adds about copies in harnesses is librarypass.ts's):
//
//   item     What Central Knot holds (LibraryItem): one current version, and On or Off. On: applied to every managed
//            harness. Off: in no harness; the item, its versions and each harness's own part stay in Central Knot.
//   harness  A tool Central Knot manages in this home: an installed tool whose Manage switch is on (presence.ts
//            managedTools). An item's `except` names the harnesses the person keeps it out of: the only thing the library
//            stores per harness that a person chose for one item. A profile (profiles.ts) may hold its own for its items
//            (`tools` and `out`), which a switch to it writes into `except` (profileplan.ts effectiveOut).
//   apply    Putting the current version into a harness, or taking its copy out. `applied` remembers which version
//            Central Knot last put or saw in each harness.
//   version  One content the item has had, with when it was made and where it came from. Every version is kept while the
//            item is in Central Knot (a deleted skill's go after History's days: skillstore.ts pruneDeleted). After the
//            migrations from before the library, which build an item's versions at once, only keepVersion and setCurrent add one.
//   found    Something a managed harness has that the library doesn't. It is no item state: a click on Add takes it in, or
//            the home's standing rule, Synchronize everything (FOUND, below).
//   source   A place items are read from and never written: a Git link the person gave (sources.ts). What it holds comes in
//            Off and follows it by its own table (A SOURCE, below); an item linked to one says which (`source`, `seen`).
//
// Content has two parts for agents and MCP servers: the shared part, which a version's hash names (an agent's name,
// description and prompt), and each harness's own part (the other fields of its file). The library keeps the latest own
// part per harness (`own`: its file as a pass last saw or wrote it), so Off then On, or Turn on after a copy was deleted by
// hand, writes the same file back, byte for byte; an MCP entry comes back with the same values, name, place and own fields
// and lines (servers.ts), after the file's other servers. A skill's version is its whole folder.
//
// THE RULE. What happens in one harness follows from three contents: L, the item's current version; H, what the harness
// holds now; A, what was applied there last. `decide` is this table, one line per row:
//
//   item or harness     harness copy H                             what happens there
//   On                  H = L                                      nothing
//   On                  H = A and L moved on; or no copy, no A     L is written
//   On                  H changed, L = A                           H becomes the current version, from that harness
//   On                  H changed and L moved on                   the latest wins; the other is kept as a version
//   On                  a copy, no A                               kept as a version, then L is written
//   On                  no copy, after A                           it was deleted by hand: the item turns Off everywhere
//   On                  no copy, where it had the item only        the same, though no A: its copy there, or its link to it,
//                       through the shared folder (THE SHARED      was deleted by hand
//                       FOLDER, below)
//   Off, or kept out    H = A, or H = L                            removed
//   Off, or kept out    H changed, L = A                           H becomes the current version, then it is removed
//   Off, or kept out    H changed and L moved on                   the latest wins, the other is kept as a version; then removed
//   Off, or kept out    a copy, no A                               the harness's own copy: left alone
//   Off, or kept out    no copy, after A                           nothing is applied there any more (forgotten)
//   either              held: it can't be given the item           nothing (its mark says why)
//   either              held: it has the item another way          nothing of Central Knot's goes there, and A is let go: when
//                                                                  the other way ends (a plugin uninstalled, say), L is written,
//                                                                  never read as a deletion; the shared folder's is the row above
//   either              a copy of its own, and it has the item     as Off there: Central Knot's copy (A) is removed, so the
//                       another way too                            item is never loaded twice (an edit in it taken in first);
//                                                                  a copy with no A is left alone, and its line says both ways
//
// One exception to "removed", an Undo's: where the click it undoes took a harness's own copy over, that copy is given back as
// the harness's own instead (no A), as before the click (librarypass.ts giveBackCopy, told by types.ts Change giveBack);
// if that write is refused, A is released at once so the harness keeps the copy it has.
//
// "H changed" is an edit made in that harness: it flows back into Central Knot whether the item is On or Off there. Of two
// edits the latest wins: an edit made on the current version (L = A) always counts, one made where L had moved on as well
// only when it is later than L. A copy with no time of its own (`at` absent: an MCP entry, whose time is its whole file's)
// can't be ordered: such an edit counts only when made on the current version, and of several the first harness wins (as
// equal times do); one made where L had moved on as well loses to L and is kept as a version. Where no time decided, the plan
// says so (Plan orderProved), and History and the notice never call the edit taken in the latest. An edit that lost is kept as
// a version that was never current (Origin replacedBy). `plan` applies the table to every managed harness of one item at once
// and says what to keep, write and remove.
//
// "Held" has two reasons, both worked out at each look and never stored: it can't be given the item (a name it can't store, a
// folder it can't write, or for an agent in Pi, which keeps agents as skills, a skill of that name there, of which Pi would
// load only one: a folder, a link to one, or a loose file Central Knot didn't put there; agents.ts agentHeld), or it has the
// item another way (`anotherWay`: for every kind, through a plugin installed there that brings the same item, linked to it or
// of the same content, turned off there or not (skills.ts pluginFor, plugins.ts partsHolding); for skills also OpenCode reading
// Claude Code's folder while the item is wanted there, a link, or a copy in ~/.agents/skills that Central Knot doesn't own).
// Only the second lets A go, since Central Knot's copy is not what the harness has. The kind answers (librarypass.ts Disk.held,
// told where the item is wanted); tests/librarypass.test.ts has a reader on a toy kind. A harness can have the item another way
// and hold a copy of its own as well (a copy in ~/.agents/skills beside one in its own folder): that copy is `present` with
// `anotherWay` (the table's last row), and the harness is decided as one the item isn't wanted in (wantedHere).
//
// An item linked to a plugin (A PLUGIN, below), in a tool with the plugin's own installer, is held first by plugins.ts pluginHolds.
//
// THE SHARED FOLDER (skills only: ~/.agents/skills, which several tools read and Central Knot never writes). A harness that has
// the item only through it, its copy there or a link in its own folder to one, holds nothing of Central Knot's, so A can't say it
// had the item. The item keeps that instead (`throughShared`: by harness, its folder there), noted by carryOut from the plan in
// the pass that sees it so, or that removes the harness's own copy as one too many; kept while that harness can't be seen for
// sure; let go when it has a copy of its own, has the item another way (a plugin's), can't take it, isn't wanted there or isn't
// managed, when its folder is made again or it is managed again (librarypass.ts guardFolders, cameBack), and by Take over of that
// folder (skills.ts runTakeOver). With it, no copy there now is the table's deletion by hand, settled as any (librarypass.ts
// copyIn); the kind says how (`sharedWay`: `copy`, its folder there gone, said "in the shared folder"; `link`, its link gone).
// While the shared folder can't be vouched for, nothing is concluded from it, nothing is written because of it, and nothing is
// taken from it: it can't be listed, or, of the folders it is known to hold (the record's, and those a link in a harness's own
// folder leads to, there or not), it is missing or lists none (skills.ts sharedListing); known to hold none, nothing can say it
// held any, and it is as it lists. Then nothing in it is a way or a copy found (skills.ts readAlsoRead), and a harness that may
// have had the item through it (it reads that folder, holds a link that leads nowhere, or had it so) is unseen: nothing turns
// Off, and nothing is written there, a new item's first copy included, until the folder is back. The problems say it once, with
// the way out for a person who did remove those skills: turn them off, and remove the links to them.
// A harness that reads that folder is unseen for an item even with a copy of its own (skills.ts readDisk), since that copy may be
// beside one away: not written over, taken in, recorded or removed; a found key with such a copy waits (FOUND, below: held back),
// and so does an Undo that would give such a copy back (librarypass.ts click). A click's result names each harness that waits.
// The price: a skill only ever in such a harness's own folder (Codex's, say) waits too until the folder is back; one in a harness
// that doesn't read it, with no link into it (Claude Code's own folder), is taken in as on any day.
//
// Other marks a harness's line can carry are a kind's own, worked out at each look from what it read and never stored, and
// they change nothing a pass does: for skills, a tool's own switch that turns the skill off there (skills.ts toolFacts, `loads`).
//
// A HARNESS THAT LEAVES (its Manage switch turned off: toolchoice.ts chooseTools; or uninstalled): Central Knot stops writing
// there, and nothing else changes. Its copies stay as they are, every item keeps its On or Off and its `applied` there, and only
// the harness's folder identity is let go (librarypass.ts forgetFolders), so its return is told apart. An item turned Off, or
// kept out of it, while it is away stays in that harness until the harness is back, and is removed there then (below: a copy
// as Central Knot left it). An edit made there meanwhile does not spread; a copy deleted there turns nothing Off.
//
// A HARNESS MANAGED AGAIN (its Manage switch turned on again, or uninstalled and back): the library wins there.
//
//   item there          the copy went meanwhile                    the copy was edited meanwhile, or is another item of that name
//   On                  L is written                               kept as a version ("was in Codex"), then L is written
//   Off, or kept out    nothing                                    kept as a version, then removed
//   deleted             nothing                                    the harness's own copy: left alone
//
// Nothing turns Off because a tool was away, and a copy as Central Knot left it (a content the item holds) is written over
// or removed as any other, a deleted item's too. This is one step before the table (`managedAgain`): for every item that had
// something applied there, A becomes what the harness holds now (no copy: nothing), its content kept as a version first;
// a deleted item keeps no new content, so a copy it never had is left with nothing applied: the table's harness's own copy.
// The table then does the rest, and later edits and deletions there count as any other. The pass takes that step once, for
// every item at once, the first time it sees the harness back with its folder there (librarypass.ts guardFolders), so it
// holds whichever pass comes first. History says each content that gave way there, and each copy removed there (librarypass.ts
// cameBack and logItem); a harness managed for the first time is the table's "a copy, no A" row, told the same way.
//
// A SOURCE (sources.ts): a Git link the person gave, read on a click and once a day (sources.ts checkDue), and never written.
// Each name read there, and each item linked to the source, meets the table in one step before the plan, all at once
// (`sourceAnswers`, a `fromSource` answer per name; librarypass.ts fromSourceStep carries them out, as it carries out Pull). S
// is the content at the source now; an item linked to the source holds which source (`source`) and the source's content it
// last took (`seen`), and nothing else about it.
//
//   at the source                        the item                    what happens
//   a name the library has no item for   none                        the item is made, Off, its first version from the source
//   S = seen                             linked                      nothing
//   S = the current version, not seen    linked                      `seen` moves on to S, and nothing else changes (`same`)
//   S changed                            linked, not changed here    S becomes the current version; On or Off stays as it is
//   S changed                            linked, changed here        nothing: the current version stays, in Central Knot and in
//                                                                    every tool, and S waits (`wait`), said on the item's row
//                                                                    and the source's; Replace there makes S current (`update`),
//                                                                    Merge there merges S into it (`merge`: MERGE, below), Keep
//                                                                    mine there keeps the current version (`keep`: KEEP MINE)
//   the name is gone, the source read    linked                      the item turns Off and its link is let go, so later reads
//     whole                                                          leave it as it is, turned back On or not, and its row and
//                                                                    the source's say so while it is Off (REMOVED, below); the
//                                                                    name back unchanged links it again ("its current version
//                                                                    this same link's", below), and its going again turns it Off
//   that item can't be read, or the      linked                      nothing; the source's row says why
//     source wasn't read whole
//   a name the library has               not linked, same content    it is linked, and that content is recorded as a version from
//                                                                    the source where it has none from that link since its latest
//                                                                    take-in (REMOVED, below); one deleted and taken in again from
//                                                                    a tool is not linked (librarypass.ts takeIn), so it comes here
//   a name the library has               not linked, its current     linked again, and S becomes current: the link was removed
//                                        version this same link's,   and added again, or the name went and came back, and the
//                                        not changed here since      item is as the link left it, On or Off
//   a name the library has               not linked and differs,     not brought in, said on the source's row; Add there
//                                        linked to another source,   brings a deleted one back, Off, as a new one comes
//                                        or deleted
//
// A skill at a link is keyed by its SKILL.md's name wherever it is read from: a link to its folder, to a folder of skills, or to a
// plugin's own folder (atlink.ts pluginItems, `link` route). A plugin's skill a marketplace lists is keyed by its folder's name, as
// every tool's copy of it is named, one at the plugin's root by the plugin's (A PLUGIN, below; pluginItems, `marketplace` route).
// Two routes, two key rules: where a skill's folder and SKILL.md name differ, the same skill through both is two items in Pi,
// OpenCode and Antigravity (pluginlibrary.ts's known miss).
//
// "Read whole", for one kind (each kind a source brings has a read of its own, by its own keys): the source was fetched, the
// link's folder is there and is no marketplace, and no plugin its repository's marketplace lists (atlink.ts holdsAt; a plugin's
// own folder is read as a link's folder, plus what its files hold elsewhere), at least one item of any kind there was read, and
// every item of this kind there was read (atlink.ts readOf decides it, the one place). An item was read when it can be brought
// in, or when it is left out by a rule (atlink.ts ItemThere `leftOut`: two of one name, a server that runs files from the
// repository, say); one that couldn't be read (a broken file, an entry with no command) was not. A source where nothing was
// read (its one skill deleted there, every one unreadable, its folder gone, a marketplace) is not read whole: no name is gone,
// and the source turns nothing Off. So a source that drops every agent and keeps a skill turns its agents Off; one agent there
// that can't be read holds back only the agents' drops, a .mcp.json that can't be read every server's, a plugin's plugin.json
// that can't be read every kind's, and an item left out none. Skills, agents and MCP servers are the kinds a source brings in
// this version.
//
// EACH TOOL'S OWN FIELDS FROM A SOURCE (an agent's `tools` or `model`, a server's `timeout`, say; a version holds the shared
// part only). Each file at the link is in one tool's form (atlink.ts agentsAt; a .mcp.json is Claude Code's: serversAt). Where
// the step makes, links or updates the item, it keeps that file, or the entry's other fields, as that tool's own part only
// where the item keeps none for that tool (librarypass.ts keepSourceOwn): a first On there writes the source's file byte for
// byte (a server's entry with the source's fields and values), and nothing set in a tool is written over. A tool with a copy keeps its own part at every pass,
// so the rule decides only for a tool with none. It is a second rule beside Pull's, which always keeps the repo's file as
// Claude Code's own part (librarypass.ts pull). Nothing records which own part is a source's and which a person's, so it has
// two costs, and is the default until the owner decides otherwise:
// - own fields changed alone at the source never arrive: the shared part's hash is as it was, so the table answers `nothing`;
//   the item's row stays as it was, and Check now says nothing came in;
// - the shared part (an agent's prompt, a server's command, say) and own fields changed together bring the shared part only:
//   the own fields stay as that tool's own part has them, which on an item never turned On is the source's first read's, for good.
//
// REMOVED AT ITS SOURCE (`removedBy`, the one place it is decided; worked out at each look, never stored): an item that is Off,
// linked to no source, has a version from a recorded source's link since it last came in from a tool (fromLinkSinceTakeIn; one
// deleted and written again by hand is not the source's), and that source's last read of its kind doesn't hold its name (a
// skill of that name there is no agent). That source's row on Sources and the item's row in the Library say so
// (sources.ts sourceFacts, which the Sources page reads too). The drop let the link go, so turning it On (its switch,
// History's Turn it on, a profile) is the revert: it is no longer Off, and nothing says it any more.
// Nor once the item is deleted, the source removed, or a read holds the name again, readable or not: unchanged here since, the
// item is linked again and follows the source (`once`); changed here, it is not brought in and never written over
// (`differs`). A read that doesn't hold the name, whole or not, leaves it.
//
// CHANGED HERE (`changedHere`, the one place it is decided): the current version is not `seen`, or a managed tool's copy holds
// an edit no pass has taken in yet, or can't be seen for sure where Central Knot applied it (a save may still be settling).
// Only content counts. The item follows its source after Off and On, a tool kept out or let in, a tool managed for the first
// time, Make current of `seen`, or an edit by hand back to exactly `seen`; it waits after Make current of any other version (an
// older one from the source too; a plugin's earlier version is no change: A PLUGIN, TAKEN BACK). While S waits nothing is stored: `seen` stays (the source's
// version the edit started from, one of its versions), and S is the source's last read, which every view reads again. No time decides between the source and
// an edit here: a tool's edit no pass has taken in is taken in by the plan after the step, and S waits. Replace (a key handed
// to the step, read from the last read) makes S current dated by its click, so an edit a tool saved before the click gives way
// to it and is kept as a version (THE RULE); its Undo puts back the version before and `seen` as it was (types.ts Change
// seen), so where it had been changed here S waits again. The step reads the tools before the guards (librarypass.ts guardFolders): a tool managed again in
// that same pass can read as changed here, and S then waits one read more; nothing reads as unchanged that is not.
//
// MERGE (`mergeFiles`, a key handed to the step as Replace's is; the kind runs the line merge: librarypass.ts Kind.merge). Three
// folders: the base (`seen`), yours (the current version) and S, compared path by path, each path a file (its bytes and its
// executable bit, apart) or a folder; an agent's paths are its three parts, its name, description and prompt, each a file
// (merge.ts mergeAgent); an MCP server's are its transport, command, arguments, working folder and URL and each environment
// variable and header by its name, each a value with no lines, so a "line merge" of one is a conflict (merge.ts mergeServer).
// Nothing is normalised: a file that differs only in its line endings or its last newline differs.
//
//   the path                                                        the merged version has
//   the same on both sides (unchanged, changed alike, or gone on    that
//     both)
//   changed on one side only (its bytes or its executable bit,      that side's
//     added or deleted)
//   a file whose bytes both sides changed, differently              the line merge of the three (git merge-file); one that
//                                                                   doesn't merge cleanly, a binary file's too, is a conflict
//   deleted on one side and changed on the other; added on both     a conflict
//     sides differently; a file on one side and a folder on the
//     other
//
// A folder that holds a file the merge keeps is kept. No conflict: S is kept as a version (never current), the merged folder
// becomes current dated by the click (Origin `merged`), `seen` moves on to S, and the plan writes it where the item is On; it
// still differs from S, so it is still changed here and the source's next change waits with S as its base. Its Undo, as
// Replace's, puts back the version before and `seen` as it was. Merged to exactly yours, it is Keep mine's outcome (below); to
// exactly S, the item follows its source again. Any conflict, or a line merge that can't run, changes nothing, and the answer
// names the conflicting files (an agent's parts), or why. Yours is the current version with every tool's edit in it: Merge's click first runs a pass for
// the item alone (sources.ts rowClick), which takes in an edit a tool holds as any pass does; a tool's copy that still
// holds a change then (a save landing between the two, or one settling) leaves Merge undone (`wait`), and it says so.
//
// KEEP MINE (`keep`, a key handed to the step as Replace's is): the current version stays, and nothing is written to a tool; S
// is kept as a version (never current) and `seen` moves on to S, so the source's next change is compared with S, and the next
// Merge reads that base from the stored versions. A Merge whose result is exactly yours ends the same way: one outcome, with
// one History entry (an `edit`, cause `source-kept`, with `seen` as it was), whose Undo moves only `seen` back (librarypass.ts
// keepMine, makeCurrent). A conflict Merge can't settle is fixed this way: make the change in yours by hand, then Keep mine.
//
// The step writes no harness: the plan after it applies the current version where the item is On, as for any new version, so
// a copy deleted by hand that no pass has seen yet turns the item Off whatever the source answered (THE RULE), and a dropped
// item's copies leave the harnesses as any Off item's do. Whether an item is linked is `linkedTo`'s alone: one linked to a
// source that is no longer recorded reads as not linked, so Remove lets go of every link at once.
//
// A PLUGIN (pluginlibrary.ts) is the other kind of source: a plugin whose skills, agents and MCP servers are written as items in
// Pi, OpenCode and Antigravity, which have no plugin installer. Its id is its plugins.json entry's (pluginrecord.ts PluginEntry `id`), its link
// sourcelink.ts pluginLink's ("the plugin pdf", never a Git link), and it is read from its marketplace's copy at a click that
// brings it into a tool, at its Update and at the automatic updates' check (pluginlibrary.ts says when); a skill of it is keyed by
// its folder's name (A SOURCE says both key rules), and a plugin that is one skill at its root by the plugin's name, never by the
// folder its files are read from, so an update to another pin, read from another copy, keeps the key (pluginlibrary.ts readPlugin,
// the one read the page, a click, Update, the automatic check and Use the plugin's all use; a tool's installed copy is named so
// by its own read, pluginitems.ts readPluginItems). Its read (SourceSeen
// `plugin`) meets the table above but for these rows, each decided in fromSource by that one field:
//
//   at the plugin                       the item                    what happens
//   a name the library has no item      none, or deleted and not    the item is made with the plugin's On, kept out of each tool
//     for                               linked (his own, let go)    the plugin is not in now (`outOf`) and of each managed tool
//                                                                   with a copy of that name (librarypass.ts fromSourceStep), so
//                                                                   arriving On writes over nothing
//   a name of its own he deleted        deleted, linked             stays deleted (`deleted`) but at a click that turns its
//                                                                   items On (`bringBack`: its On, Add, a box ticked, Update)
//   a name the library has              not linked, same content    nothing: no link, no write, his in every tool (`alike`)
//   a name the library has              not linked, other content   his stays (`differs`), said beside Use the plugin's
//                                                                   (pluginlibrary.ts itemsView `yours`); taken at that click
//                                                                   alone (`take`: TAKE, below)
//   anything, read or not               linked, changed here        let go (`let-go`): unlinked, the person's own item from then on,
//                                                                   kept where it is (On, out of each managed tool with no copy
//                                                                   of it then); never linked again or written over while it differs.
//                                                                   Before every other row, so the plugin's drop never turns it Off
//   S changed                           linked, a tool's copy       nothing, until a read where it can be seen: no version of a
//                                       can't be seen for sure      plugin ever waits, and no Merge, Replace or Keep mine is asked
//   S = seen                            linked, taken back to a     nothing (nothing else puts S back), but at a click on its
//                                       version it gave earlier     Update (`update`), with every copy seen: S becomes current
//                                       (TAKEN BACK)
//
// TAKEN BACK (`takenBack`, the one place it is decided): a version this same plugin gave earlier, other than the one it last gave
// (`seen`), made current again (History's Undo or Use the version before this, Versions' Make current), is no change here. It is what
// the item is compared with in place of
// `seen`, which stays at what the plugin last gave, and nothing else is stored. So the item stays the plugin's; while the
// plugin still gives `seen` (the version he took back from), only a click on the plugin's Update makes it current again, once
// every copy can be seen: a pass, the automatic check, a sibling item's update, the plugin's On, Add, a box ticked, a tool
// managed again and a profile switch leave it, each tool it is wanted in given the version taken back (a name he deleted is
// still brought back by the clicks that bring the plugin in). Any other content the plugin gives is S changed, by a click or
// the automatic check alike. Its page offers Update for it, and the automatic check counts nothing for it (pluginlibrary.ts
// itemsView, `ready` and `due`). An edit no pass has taken in still comes first and lets it go, and so does a version made
// current that the plugin never gave (his, one TAKE kept) or another link gave.
//
// PLACED ALONE: in Claude Code, Copilot CLI and Codex, which take the plugin itself, an item linked to it is the plugin's alone
// (plugins.ts pluginHolds), but where its entry marks it placed alone in that tool (pluginrecord.ts PluginEntry `alone`, made by
// Put only <item> here: marketplaces.ts turn) and the plugin isn't installed there: then it is the library's there as in Pi,
// in or out by its own On and `except`. The mark is permission only. The plugin installed there, on or off, always wins (the
// install clears the mark and takes Central Knot's copy out: marketplaces.ts turn).
//
// THE MOVE: a build before this one named that root skill for the folder it read the plugin from, the marketplace's folder for
// it or its own copy's (earlierRootName). The plugin's next read moves it once, where the read's one skill is the root skill and
// the one skill linked to the plugin has such a name: the root skill is made in its place, On or Off as it was and kept out of
// what it was kept out of, and each profile that named it names the root skill (pluginlibrary.ts runItems). Otherwise the old
// item is dropped as any other, and the result names each profile that still names it. Until that read, a copy under a copy's
// name (24 hex digits) is keyed as that build keyed it, by the plugin's name where a tool has the plugin installed whole
// (profileplan.ts pluginLive), so a profile switch meanwhile keeps or removes it as that build would.
//
// TAKE (librarypass.ts take): a take is one item, in one tool, by one click. It writes in that tool only (SourceSeen plugin `into`),
// and only when that tool can hold the plugin's version (takeHeld; else nothing changes, and the click is told why); it never
// writes, removes or re-reads as its own a copy in any other tool, whatever that tool is doing: each, managed or not, with a copy
// or something applied, is kept out and let go, so the plugin's Off or an untick never removes it. His version stays a version,
// the plugin's becomes current, the item is linked with the plugin's On. Its entry (an `edit`, cause `plugin-taken`) records his
// On and `except` before it, and where the click's tool held other than his current version, that copy (`tookFrom`); its Undo
// (historyactions.ts, librarypass.ts untake) gives back exactly what the click changed: his version, unlinked, those two, that copy.
//
// "Changed here" for a plugin's item is CHANGED HERE but for a copy that can't be seen for sure, which lets nothing go, and for a
// version it gave earlier made current again, which is no change (editedHere, TAKEN BACK). Every pass takes the let-go row for
// each item linked to a recorded plugin, whether or not it reads the plugin (librarypass.ts letGo), so an edit is let go at the
// look that sees it; the plugin's own clicks on its items are taken only while the item is still linked to it (types.ts Change
// forPlugin). "Linked" reads the ids of plugins.json and sources.json alike (sourcestore.ts recordedIds), so a Git source never
// takes a plugin's item, nor the reverse. Nothing else is stored
// about a plugin's read: what it holds is read again at each of those moments. One thing is stored about a click's Undo: an
// item the click made goes back placed in no tool (`unplaced`), so the plugin's next On places it as it places a name it makes.
//
// Two promises hold the model together:
// - H unseen is never H gone. A copy the adapter can't see for sure (unreadable, half saved, inside the settle window,
//   its folder away) is `unseen`, and nothing happens in that harness. Of what a harness holds, only a copy that is really
//   gone turns an item Off.
// - Version first, disk second. A content is stored and recorded as a version (keepVersion, setCurrent) before any harness
//   file is written over or removed. A crash in between leaves a version too many, never a content too few, and the next
//   pass finds H = A and finishes the write or the removal.
//
// Nothing else is stored but `throughShared` (THE SHARED FOLDER) and `unplaced` (A PLUGIN). Whether a harness can't hold the item or has it another way
// is a `held` copy, worked out at each look with its reason and shown as that harness's mark. A library item never waits for a
// choice: the copy question exists only when a found item whose copies differ is taken in.
//
// Skills, agents and MCP servers are on it. A harness's own part (`own`) is kept by its text's hash: an agent's whole file, an
// MCP entry's own fields (a fragment of a settings file the harness shares with other things); a skill has none, its whole
// folder being shared. `key` compares names as macOS compares file names (itemKey), so two names in one harness that differ
// only by case can't be told apart: each kind makes both unseen.
//
// FOUND, AND WHAT TAKES IT IN. A key a managed harness has, with no live item for it in the library (none, or a tombstone), is
// found. Two things take it in, each as an Add does (On everywhere, from one copy; librarypass.ts takeIn): a click on its Add,
// and the home's standing rule, Synchronize everything (share.ts SyncRecord syncEverything), in the background pass and Sync
// once (librarypass.ts PassOptions background). `takeInAnswer` is this table: each column reads down to its first answer
// ("on": the next row decides).
//
//   what the key has                                 a click on Add                       Synchronize everything
//   a copy held back (a reader's own while the       refused, saying why                  left found: its row says why
//     shared folder is away: THE SHARED FOLDER)
//   no copy that can be read                         refused: no copy to take in          left found, quietly
//   the record holds it deleted                      on: its tombstone is lifted          left found, for good
//   every copy switched off by its tool's own switch on                                   left found: its row keeps Add
//   a copy whose own time is inside the settle       on                                   left for the next pass
//     window of the pass's clock
//   a copy chosen that is gone or changed since      refused: choose again                (the rule chooses none)
//   copies that differ, none chosen                  waits: the row asks which, the       left found, with the row's question
//                                                    latest preselected (latestCopy)      (first setup walks through these)
//   otherwise                                        taken in from the one content, or the copy chosen
//
// Not found at all, so in neither column: a copy of an item that is Off, or in a harness the item is kept out of (the table
// above: "the harness's own copy: left alone"); a copy a harness has that can't be read (unseen; so is every copy of a plugin's
// part's name while it waits to be moved to the library: partsmigrate.ts); a copy in a harness not managed;
// and a loose file in Pi's skills folder, where Pi keeps agents as skills, that the agents record doesn't say Central Knot
// applied there: it is the person's own skill, never read as an agent and never replaced, and it holds that agent out of Pi
// (agentfiles.ts readAgents). A copy
// a harness has another way (a skill's link or ~/.agents/skills copy) is one it can be taken in from; that place is not
// written (Take over stays a click). Nothing about found copies is stored: the rule takes in what is found at each pass, so
// switching it on takes in everything found then. The page reads the same answers (each kind's view, through lookFor), with
// the settle window passed.
//
// Worked examples, one per row of each table: tests/library.test.ts. The same on real files: tests/agents.test.ts,
// tests/skills.test.ts, tests/servers.test.ts and, for A SOURCE, tests/sources.test.ts, tests/sourceagents.test.ts and
// tests/sourceservers.test.ts.
import { linkLabel } from './sourcelink.ts';
import type { HarnessId } from './types.ts';
import { toolName } from './words.ts';

/** Every kind of item on the library. A new kind adds its name here first (librarypass.ts's header has the rest of the recipe). */
export type ItemKind = 'skill' | 'agent' | 'mcp';

/**
 * Where a version came from: taken in from a harness that had it (`found`, or `chosen` among copies that differed), edited
 * by hand in a harness (`edited`), a harness's copy that gave way to the current version (`was-in`), Pull (`pulled`), read
 * at a source (`source`, with its `link` as given), Merge's of a source's version into it (`merged`, with that `link`), an
 * earlier version made current (`made-current`), or the record from
 * before the library (`migrated`). `replacedBy`: on a version that was never current, the version that took its place, which
 * its line on the page is compared with (noteAgainst): a `was-in` copy, or an edit that gave way (plan). Absent in older
 * records, where an edit that lost reads as current once.
 */
export interface Origin { how: 'found' | 'chosen' | 'edited' | 'was-in' | 'pulled' | 'source' | 'merged' | 'made-current' | 'migrated'; harness?: HarnessId; replacedBy?: string; link?: string }

/**
 * One content an item has had. `at`: when it was made (a harness file's own time for a copy taken in; a source's head commit's
 * for one a source's read made current, but Replace's, which is its click's (A SOURCE); else the click's), shown beside it.
 */
export interface Version { hash: string; at: string; from: Origin }

/**
 * A listed version's note, against what noteAgainst says, as each kind compares the contents (agents.ts changesOf) and its row
 * says it (libraryrow.ts versionChange): `changed`, the parts of it that differ from the version current before it; `differs`,
 * for a version that was never current, the parts that differ from the version that took its place. Each part by the kind's
 * word for it ("prompt"). `first`: the first version, taken alone. `none`: nothing to note (the copy chosen among several: its
 * words say so). `unknown`: a content no longer kept.
 */
export type VersionChange = { changed: string[] } | { differs: string[] } | 'first' | 'none' | 'unknown';

/** One originating tool and normalized on-disk copy location recorded on a switch-off aggregate Undo tombstone. */
export interface RuleUndoOrigin { harness: HarnessId; where: string }
/** Provenance and any unresolved give-back copies recorded on a switch-off aggregate Undo tombstone. */
export interface RuleUndoTombstone { from: RuleUndoOrigin[]; giveBack?: Partial<Record<HarnessId, string>> }

/** One item as Central Knot holds it. The same shape for every kind. */
export interface LibraryItem {
  /** Its name as one key across harnesses (lower case, as macOS compares file names). */
  key: string;
  /** Its name as written, which its files in the harnesses take. */
  name: string;
  /**
   * The only item state a person sets: On (applied to every managed harness but `except`) or Off (in none). A deleted item
   * keeps it as it was, so Restore only lifts the tombstone (`deleted` comes first: wantedIn).
   */
  on: boolean;
  /** The current version: the content On applies. */
  hash: string;
  /** Every content it has had, in the order Central Knot took them, newest first (`listed` shows one per content, the current one first). */
  versions: Version[];
  /**
   * The harnesses it is kept out of: by the person's switch, or, for a plugin's item, each a placement never put it in
   * (pluginlibrary.ts clickOn and onlyRun), which nothing tells apart: its words say "not in" there (libraryrow.ts placeTag).
   */
  except: HarnessId[];
  /** A: the version Central Knot last put or saw in each harness. No entry: nothing applied there. */
  applied: Partial<Record<HarnessId, string>>;
  /** Each harness's own part as a pass last saw or wrote it, by the name the kind's store keeps it under. Stays after Off, for the next On. */
  own: Partial<Record<HarnessId, string>>;
  /** The harnesses it is wanted in that have it only through the shared skills folder, each with its folder's name there (THE SHARED FOLDER). */
  throughShared?: Partial<Record<HarnessId, string>>;
  /** Deleted from Central Knot (a tombstone): in no harness, and a copy that turns up is found, never taken in by itself unless cleanly reversed by a switch-off aggregate Undo (`ruleUndo`). */
  deleted?: { at: string; id?: string; ruleUndo?: RuleUndoTombstone };
  /**
   * A plugin's item its click made, as that click's Undo left it (pluginlibrary.ts itemsBack): Off and placed in no tool, so no
   * tool has a copy of it (profileplan.ts pluginLive); `except` stays as the click left it, for its own On. The plugin's next On
   * places it as it places a name it makes (pluginlibrary.ts clickOn). Dropped when it is placed or taken in (librarypass.ts turn
   * for an On, fromSourceStep's make, take, takeIn).
   */
  unplaced?: true;
  /**
   * A plugin sibling item recorded only by `Put only`'s source-only sibling pass (pluginlibrary.ts onlyRun), before any
   * confirmed placement or deliberate Library action. Cleared permanently once placed or acted on in the Library.
   */
  stagedByPutOnly?: true;
  /** The source it is linked to (sources.ts SourceRecord `id`): linked only while that source is recorded (the header's A SOURCE). */
  source?: string;
  /**
   * The source's content this item last took (made current, or found current already); it stays while a version waits there,
   * as the base of the change made here (the header's CHANGED HERE). Set and let go with `source`.
   */
  seen?: string;
}

/** An item's key, from its name as a harness writes it: one key across harnesses, compared as macOS compares file names (LibraryItem key). */
export const itemKey = (name: string) => name.normalize('NFC').toLowerCase();

/** One item of a plugin placed alone in a tool that takes plugins, as its plugin's entry records it (A PLUGIN, PLACED ALONE): `kind:key`. */
export const aloneId = (kind: ItemKind, key: string) => `${kind}:${key}`;
/** The tools that take plugins with some item of a plugin placed alone there, by its entry's marks (pluginrecord.ts PluginEntry `alone`). */
export const aloneTools = (alone: Partial<Record<HarnessId, readonly string[]>> | undefined) => Object.keys(alone ?? {}) as HarnessId[];
/** The tools that take plugins where an item is placed alone, by its plugin's entry's marks (pluginrecord.ts PluginEntry `alone`). */
export const aloneIn = (alone: Partial<Record<HarnessId, readonly string[]>> | undefined, kind: ItemKind, key: string): HarnessId[] =>
  aloneTools(alone).filter(tool => alone![tool]!.includes(aloneId(kind, key)));

export const newItem = (key: string, name: string): LibraryItem =>
  ({ key, name, on: false, hash: '', versions: [], except: [], applied: {}, own: {} });

/** Whether a record's value has an item's shape (a record is read from disk, so nothing about it is taken on trust). */
export function isLibraryItem(value: unknown): value is LibraryItem {
  const item = value as Partial<LibraryItem> | null;
  const text = (entry: unknown) => typeof entry === 'string';
  const texts = (map: unknown) => !!map && typeof map === 'object' && !Array.isArray(map) && Object.values(map).every(text);
  const version = (entry: Partial<Version> | null) => text(entry?.hash) && text(entry?.at) && text(entry?.from?.how);
  const origin = (entry: Partial<RuleUndoOrigin> | null) => text(entry?.harness) && text(entry?.where) && entry!.where!.length > 0;
  const ruleUndo = (entry: Partial<RuleUndoTombstone> | null) => !!entry && typeof entry === 'object' && Array.isArray(entry.from) && entry.from.every(origin) && (entry.giveBack === undefined || texts(entry.giveBack));
  const deleted = (entry: LibraryItem['deleted']) => !!entry && typeof entry === 'object' && text(entry.at) && (entry.id === undefined || text(entry.id)) && (entry.ruleUndo === undefined || ruleUndo(entry.ruleUndo));
  return !!item && typeof item === 'object' && text(item.key) && text(item.name) && typeof item.on === 'boolean' && text(item.hash)
    && Array.isArray(item.versions) && item.versions.every(version) && Array.isArray(item.except) && texts(item.applied) && texts(item.own)
    && (item.throughShared === undefined || texts(item.throughShared))
    && (item.deleted === undefined || deleted(item.deleted)) && (item.source === undefined || text(item.source)) && (item.seen === undefined || text(item.seen))
    && (item.unplaced === undefined || item.unplaced === true)
    && (item.stagedByPutOnly === undefined || item.stagedByPutOnly === true);
}

/** Where the current version is in `versions`: the newest entry that holds the current content (an earlier entry may hold it too). */
export const currentIndex = (item: Pick<LibraryItem, 'hash' | 'versions'>) => item.versions.findIndex(version => version.hash === item.hash);

/**
 * The versions as a person reads them, one per content: the current one first, then the others in the order Central Knot
 * took them, newest first, each content at its newest entry (an earlier entry with the same content, such as the one a
 * Make current went back to, is folded into it). Not by their times: a file can carry any time, and a copy kept as a
 * version may be taken after the current one. `versions` itself keeps every entry.
 */
export function listed(item: Pick<LibraryItem, 'hash' | 'versions'>): Version[] {
  const at = currentIndex(item), seen = new Set<string>();
  const ordered = at < 0 ? item.versions : [item.versions[at], ...item.versions.filter((_, index) => index !== at)];
  return ordered.filter(version => !seen.has(version.hash) && !!seen.add(version.hash));
}

/**
 * Whether a version was never the item's current version: a copy that gave way (`was-in`), or one beaten by the version that
 * took its place (`replacedBy`). The one place this is decided.
 */
export const neverCurrent = (from: Origin) => from.how === 'was-in' || from.replacedBy !== undefined;

/**
 * What a listed version's note (VersionChange) compares it with, for every kind (each kind's changesOf compares the contents):
 * a version that was never current, the version that took its place (`differs`); any other, the version current before it
 * (`changed`), passing over versions that were never current. With none, it is the first version, unless copies were taken in
 * with it (`none`: the copy chosen, or Pull's over copies found here, each of which a `was-in` names).
 */
export function noteAgainst(item: Pick<LibraryItem, 'versions'>, version: Version): { how: 'changed' | 'differs'; against: string } | 'first' | 'none' {
  if (version.from.replacedBy) return { how: 'differs', against: version.from.replacedBy };
  const before = item.versions.slice(item.versions.indexOf(version) + 1).find(older => !neverCurrent(older.from));
  if (before) return { how: 'changed', against: before.hash };
  const takenWith = version.from.how === 'chosen' || item.versions.some(other => other.from.how === 'was-in' && other.from.replacedBy === version.hash);
  return takenWith ? 'none' : 'first';
}

/** Whether the item should be in this harness: On, not deleted, and not kept out of it. */
export const wantedIn = (item: Pick<LibraryItem, 'on' | 'deleted' | 'except'>, harness: HarnessId) =>
  item.on && !item.deleted && !item.except.includes(harness);

/** A version in words: "edited in Codex", "was in Copilot CLI", "from github.com/owner/repo", "made current again", "merged with …’s version". */
export function originWords({ how, harness, link }: Origin): string {
  const where = harness ? toolName(harness) : 'a harness';
  return { found: `found in ${where}`, chosen: `chosen from ${where}`, edited: `edited in ${where}`, 'was-in': `was in ${where}`,
    pulled: 'pulled from the Git repo', source: `from ${link ? linkLabel(link) : 'a source'}`, merged: `merged with ${link ? linkLabel(link) : 'a source'}’s version`,
    'made-current': 'made current again', migrated: 'from before Central Knot kept versions' }[how];
}
/** A version named in a sentence: "the version edited in Codex", "the version that was in Copilot CLI". */
export const theVersion = (from: Origin) => `the version ${from.how === 'was-in' ? 'that ' : ''}${originWords(from)}`;

// ---------- The rule ----------

/**
 * H: what a harness holds of an item now. `at`: when its copy was last changed (ms); absent for a copy with no time of its
 * own (an MCP entry, whose time is its whole file's), which "latest" can't order (latestEdit). Nothing of Central Knot's
 * happens in a harness whose copy is `unseen` (it can't be seen for sure, or a hold such as sourcestore.ts pluginsRecordHold keeps
 * it as it is) or `held` (it can't be given the item; with `anotherWay`, it has the item another way: the header says which is
 * which), and `why` says it on the page. THE SHARED FOLDER:
 * `throughShared`, the other way is that folder, at its folder there; `sharedWay`, it had it so and that folder (`copy`) or its
 * link to it (`link`) was deleted by hand; `locked`, `true` on a held copy when the tool's own folder cannot be written, or that
 * folder's reason on a present copy—read by the forecast (librarypass.ts joinCounts) only, ignored by passes.
 */
export type HarnessCopy = { is: 'present'; hash: string; at?: number; anotherWay?: string; throughShared?: string; locked?: string }
  | { is: 'absent'; sharedWay?: 'copy' | 'link' } | { is: 'unseen'; why: string } | { is: 'held'; why: string; anotherWay?: true; throughShared?: string; locked?: true };

/**
 * Whether the item should be in this harness's own folder: wanted there (wantedIn), and the harness doesn't have it another
 * way as well as its own copy (`anotherWay` on a present copy: the table's last row), where its own copy is one too many.
 */
export const wantedHere = (wanted: boolean, copy: HarnessCopy) => wanted && !(copy.is === 'present' && copy.anotherWay);

/**
 * The table's results, one per row. `forget`: nothing of Central Knot's is there any more (a removal owed where the copy is
 * gone already, or a harness that has the item another way), so A is let go. `take-in` (L = A) and `latest-wins` (L moved on
 * too) are both an edit in that harness; they differ only in when the edit counts (latestEdit).
 */
export type Verdict = 'nothing' | 'write' | 'take-in' | 'latest-wins' | 'keep-then-write' | 'turn-off' | 'remove' | 'own-copy' | 'forget';

/**
 * The rule for one harness (the table above). `wanted`: the item is On and this harness is not excepted (wantedIn).
 * `current` is L, `copy` is H, `applied` is A.
 */
export function decide(wanted: boolean, current: string, copy: HarnessCopy, applied: string | undefined): Verdict {
  if (copy.is === 'held' && copy.anotherWay) return applied === undefined ? 'nothing' : 'forget';
  if (copy.is === 'unseen' || copy.is === 'held') return 'nothing';
  if (!wantedHere(wanted, copy)) {
    if (copy.is === 'absent') return applied === undefined ? 'nothing' : 'forget';
    if (applied === undefined) return 'own-copy';
    if (copy.hash === applied || copy.hash === current) return 'remove';
    return applied === current ? 'take-in' : 'latest-wins';
  }
  if (copy.is === 'absent') return applied === undefined && !copy.sharedWay ? 'write' : 'turn-off';
  if (copy.hash === current) return 'nothing';
  if (applied === undefined) return 'keep-then-write';
  if (copy.hash === applied) return 'write';
  return applied === current ? 'take-in' : 'latest-wins';
}

/** What a pass does for one item, in the order it is done: versions first (`takeIn`, `keep`), then the harnesses' files. */
export interface Plan {
  /** The harness whose changed copy becomes the current version. */
  takeIn?: HarnessId;
  /**
   * Whether times prove the edit taken in came after every other edit beside it (latestEdit). False where they can't: two edits'
   * times are equal or missing, so the harnesses' order decided, or an edit with no time lost to the rule beside it. True where
   * no edit is taken in.
   */
  orderProved: boolean;
  /** The item turns Off: the harness where its copy was deleted by hand. */
  turnedOffBy?: HarnessId;
  /** It had the item only through the shared folder, and its copy there or its link to it went (HarnessCopy `sharedWay`), as History and the notice say. */
  sharedWay?: 'copy' | 'link';
  /** What carryOut keeps as LibraryItem throughShared, where any harness has it so (THE SHARED FOLDER). */
  throughShared?: Partial<Record<HarnessId, string>>;
  /** Copies to keep as versions before they are written over or removed, each with where it came from. */
  keep: { harness: HarnessId; from: Origin }[];
  /** Harnesses the current version is written to. */
  write: HarnessId[];
  /** Harnesses whose copy is removed. */
  remove: HarnessId[];
  /** Harnesses where a removal was owed and the copy is gone already: nothing is applied there any more. */
  forget: HarnessId[];
  /** Harnesses that hold the current version already. */
  current: HarnessId[];
  /** Harnesses with a copy of their own, which Central Knot never applied, while the item is Off or kept out of them: left alone. */
  ownCopy: HarnessId[];
}

export type Copies = Partial<Record<HarnessId, HarnessCopy>>;

/**
 * The part of a plan that concerns some harnesses, which a pass that writes there alone carries out (librarypass.ts PassOptions
 * `writeIn`: a plugin's Put only and its Undo; a tool's line's switch and its Undo, with the harnesses that read that one's folder):
 * their writes, removals, kept copies and bookkeeping, and an edit taken in from one of them or a copy deleted there by hand. Every
 * other harness keeps what it holds, an owed write or removal included, for the next pass.
 */
export function planIn(made: Plan, harnesses: readonly HarnessId[]): Plan {
  const here = (list: HarnessId[]) => list.filter(each => harnesses.includes(each));
  const one = (harness?: HarnessId) => (harness && harnesses.includes(harness) ? harness : undefined);
  return { ...made, takeIn: one(made.takeIn), turnedOffBy: one(made.turnedOffBy),
    keep: made.keep.filter(each => harnesses.includes(each.harness)), write: here(made.write), remove: here(made.remove), forget: here(made.forget),
    current: here(made.current), ownCopy: here(made.ownCopy) };
}

/** The item as a plan settles `takeIn` and `turnedOffBy`: what `plan` checks each harness against, and what `joinCounts` checks holds against. */
export const planAfter = (item: LibraryItem, copies: Copies, { takeIn, turnedOffBy }: Pick<Plan, 'takeIn' | 'turnedOffBy'>): LibraryItem =>
  ({ ...item, on: item.on && !turnedOffBy, hash: takeIn ? (copies[takeIn] as { hash: string }).hash : item.hash });

/**
 * Applies the rule to every managed harness of one item (`copies`: what each holds now, in the harnesses' order).
 * Two things concern the whole item, so they are settled first: which edit becomes the current version (latestEdit), and
 * whether a copy deleted by hand turns the item Off. Then each harness follows the table against the item as it will be:
 * there the harness taken in holds the current version, and every other edit has lost to it.
 */
export function plan(item: LibraryItem, copies: Copies): Plan {
  const harnesses = Object.keys(copies) as HarnessId[];
  const verdict = (state: LibraryItem, harness: HarnessId) => decide(wantedIn(state, harness), state.hash, copies[harness]!, state.applied[harness]);
  const { takeIn, orderProved } = latestEdit(item, copies, new Map(harnesses.map(harness => [harness, verdict(item, harness)])));
  const turnedOffBy = harnesses.find(harness => verdict(item, harness) === 'turn-off');
  const after = planAfter(item, copies, { takeIn, turnedOffBy });
  const taken = after.hash;
  const made: Plan = { takeIn, orderProved, turnedOffBy, keep: [], write: [], remove: [], forget: [], current: [], ownCopy: [] };
  const known = new Set(item.versions.map(version => version.hash));
  for (const harness of harnesses) {
    const copy = copies[harness]!, does = verdict(after, harness), wanted = wantedHere(wantedIn(after, harness), copy);
    const lost = does === 'take-in' || does === 'latest-wins';
    // A copy about to be written over or removed is kept first, unless the library has that content already. Either way it
    // was never current: the version taken in, or the current one, took its place.
    if (copy.is === 'present' && !known.has(copy.hash) && (lost || does === 'keep-then-write')) {
      made.keep.push({ harness, from: { how: does === 'keep-then-write' ? 'was-in' : 'edited', harness, replacedBy: taken } });
      known.add(copy.hash);
    }
    if (does === 'write' || does === 'keep-then-write' || (lost && wanted)) made.write.push(harness);
    else if (does === 'remove' || lost) made.remove.push(harness);
    else if (does === 'forget') made.forget.push(harness);
    else if (does === 'own-copy') made.ownCopy.push(harness);
    else if (does === 'nothing' && copy.is === 'present' && copy.hash === after.hash && wanted) made.current.push(harness);
  }
  const gone = turnedOffBy && copies[turnedOffBy];
  if (gone?.is === 'absent' && gone.sharedWay) made.sharedWay = gone.sharedWay;
  // Had through the shared folder: seen so now (its own copy beside removed as one too many), or kept while it can't be seen for
  // sure; nothing where the item isn't wanted.
  const through = harnesses.flatMap(harness => { const copy = copies[harness]!;
    const now = copy.is === 'held' || (copy.is === 'present' && made.remove.includes(harness)) ? copy.throughShared : undefined;
    const folder = copy.is === 'unseen' ? item.throughShared?.[harness] : now;
    return folder && wantedIn(after, harness) ? [[harness, folder] as const] : []; });
  if (through.length) made.throughShared = Object.fromEntries(through);
  return made;
}

/** The harnesses whose copy holds an edit no pass has taken in yet, by a plan: the one it takes in, and those it keeps as versions. */
export const pendingEdits = (made: Plan): HarnessId[] => [...(made.takeIn ? [made.takeIn] : []), ...made.keep.filter(kept => kept.from.how === 'edited').map(kept => kept.harness)];
/** The harnesses whose copy holds a change no pass has taken in yet: an edit (pendingEdits), or the copy deleted by hand that turns the item Off. */
export const pendingChanges = (made: Plan): HarnessId[] => [...pendingEdits(made), ...(made.turnedOffBy ? [made.turnedOffBy] : [])];

/**
 * The edit that becomes the current version (`takeIn`), among the harnesses whose copy is one (`verdicts`): the latest. An edit
 * made on the current version (`take-in`) always counts; one made where the current version had moved on as well (`latest-wins`)
 * only when it is later than the current version. A copy with no time of its own is later than nothing: of several edits
 * that count, the first harness wins where none has a time (the sort keeps the harnesses' order), as where two times are equal.
 * `orderProved` says which decided (Plan orderProved), here where it is decided: a time, only where the next edit that counts
 * is earlier by time and every edit that lost to the rule has a time (so it was earlier than the current version).
 */
function latestEdit(item: LibraryItem, copies: Copies, verdicts: Map<HarnessId, Verdict>): Pick<Plan, 'takeIn' | 'orderProved'> {
  const timeOf = (harness: HarnessId) => (copies[harness] as { at?: number }).at, at = (harness: HarnessId) => timeOf(harness) ?? -Infinity;
  const currentSince = Date.parse(item.versions[currentIndex(item)]?.at ?? '') || 0;
  const edits = [...verdicts].filter(([, does]) => does === 'take-in' || does === 'latest-wins');
  const counts = (harness: HarnessId, does: Verdict) => does === 'take-in' || at(harness) > currentSince;
  // Two copies with no time compare as NaN, which a sort takes as equal: they stay in the harnesses' order.
  const [takeIn, next] = edits.filter(([harness, does]) => counts(harness, does)).map(([harness]) => harness).sort((first, second) => at(second) - at(first));
  const lostUntimed = edits.some(([harness, does]) => !counts(harness, does) && timeOf(harness) === undefined);
  return { takeIn, orderProved: !takeIn || ((!next || at(takeIn) > at(next)) && !lostUntimed) };
}

/**
 * A harness managed again (the header's second table), for one item: the step before the table. Where something was applied,
 * A becomes what the harness holds now: its copy's content, or nothing where it has no copy of its own. Returns the version
 * to keep first when that content is not one of the item's ("was in Codex", given way to the current version); the caller
 * keeps it (keepVersion) before any harness file changes. A deleted item keeps no new content: a copy it never had is left
 * with nothing applied (the harness's own copy). A copy that can't be seen leaves A as it is.
 */
export function managedAgain(item: LibraryItem, harness: HarnessId, copy: HarnessCopy): Version | undefined {
  if (item.applied[harness] === undefined || copy.is === 'unseen') return undefined;
  const holds = copy.is === 'present' && item.versions.some(version => version.hash === copy.hash);
  if (copy.is !== 'present' || (item.deleted && !holds)) { delete item.applied[harness]; return undefined; }
  item.applied[harness] = copy.hash;
  return holds ? undefined : { hash: copy.hash, at: versionAt(copy.at), from: { how: 'was-in', harness, replacedBy: item.hash } };
}

/** A version's time for a copy taken in: the copy's own time, or the time it is taken where it has none (an MCP entry). */
export const versionAt = (at: number | undefined) => new Date(at ?? Date.now()).toISOString();

// ---------- A source ----------

/** What a source holds of one name now: its content, gone (the source read whole), or unreadable. */
export type AtSource = { hash: string } | 'gone' | 'unreadable';
/**
 * Whom an item is linked to, as one source sees it: that source (`this`), another one still recorded (`another`), none; or
 * none now, but its current version is one this same link gave and nothing has changed it since (`once`: the link was
 * removed and added again).
 */
export type LinkedTo = 'this' | 'another' | 'once' | 'none';
/** The source an item is linked to, among those the home records now (`recorded`, by id); none for one no longer recorded. */
export const linkedSource = (item: Pick<LibraryItem, 'source'> | undefined, recorded: ReadonlySet<string>) =>
  (item?.source && recorded.has(item.source) ? item.source : undefined);
/** The one reader of whom an item is linked to (LinkedTo), as the source `id`, read from `link`, sees it. */
export function linkedTo(item: LibraryItem | undefined, { id, link }: { id: string; link: string }, recorded: ReadonlySet<string>): LinkedTo {
  const at = linkedSource(item, recorded);
  if (at) return at === id ? 'this' : 'another';
  const current = item?.versions[currentIndex(item)];
  return current?.from.how === 'source' && current.from.link === link ? 'once' : 'none';
}
/**
 * The header's A SOURCE table's answer for one name, a row each: the item is made (`make`: Off; a deleted one brought back by
 * Add), linked (`link`), only `seen` moves on (`same`: S is the current version already), S becomes current (`update`; Replace's
 * too), S waits for the person (`wait`: the item was changed here), S is merged into the current version (`merge`: Merge's
 * answer alone, never a row's), S is kept as a version and the current one stays (`keep`: Keep mine's alone), the item turns
 * Off and is let go (`drop`), or `nothing`. A name the library has that is not brought in says why: its content differs
 * (`differs`; for a plugin, a name it has that the library has unlinked and doesn't take), it is another source's (`another`),
 * or it is deleted (`deleted`). A plugin's item changed here is let go (`let-go`); a name he has of the same content is left as
 * it is (`alike`), and one of other content taken at Use the plugin's (`take`: A PLUGIN, TAKE).
 */
export type SourceAnswer = 'make' | 'link' | 'same' | 'update' | 'wait' | 'merge' | 'keep' | 'drop' | 'nothing' | 'differs' | 'another' | 'deleted' | 'let-go' | 'take' | 'alike';

/**
 * What the table is told of one name besides the item and S: what each managed tool holds of the item now (librarypass.ts
 * copiesOf; none, for what the record alone says), and a click on the source's row for it, Add on a deleted one (`bringBack`;
 * for a plugin, a click that brings it in, which brings back a name of its own he deleted: A PLUGIN), or Replace, Merge or Keep
 * mine on one whose version waits (`replace`, `merge`, `keep`); for a plugin, Use the plugin's (`take`), and its Update (`update`,
 * which brings back the version an item was taken back from: TAKEN BACK).
 */
export interface SourceAsked { copies?: Copies; bringBack?: boolean; replace?: boolean; merge?: boolean; keep?: boolean; plugin?: boolean; take?: boolean; link?: string; update?: boolean }

/**
 * The header's A SOURCE table for one name: `item` is the library's for its key (deleted or not), `here` what the source holds.
 * `asked.plugin`: the source is a plugin, whose rows differ (A PLUGIN); `asked.link`, the link it is read from (TAKEN BACK).
 */
export function fromSource(item: LibraryItem | undefined, here: AtSource, linked: LinkedTo, asked: SourceAsked = {}): SourceAnswer {
  const copies = asked.copies ?? {}, plugin = !!asked.plugin;
  // What a plugin's item is compared with: `seen`, or the version he took it back to (TAKEN BACK).
  const back = plugin && !!item && takenBack(item, asked.link), base = back ? item.hash : item?.seen;
  if (plugin && item && !item.deleted && linked === 'this' && editedHere(item, base, copies)) return 'let-go';
  if (here === 'unreadable') return 'nothing';
  if (here === 'gone') return item && !item.deleted && linked === 'this' ? 'drop' : 'nothing';
  if (!item) return 'make';
  if (item.deleted) return asked.bringBack || (plugin && linked !== 'this') ? 'make' : 'deleted';
  if (linked === 'another') return 'another';
  if (linked === 'none' && !plugin) return here.hash === item.hash ? 'link' : 'differs';
  if (linked === 'none') return here.hash === item.hash ? 'alike' : asked.take ? 'take' : 'differs';
  // Its current version is the one this same link gave, so only an edit a tool holds can have changed it since: then it differs.
  if (linked === 'once') return here.hash === item.hash ? 'link' : changedHere(item, item.hash, copies) ? 'differs' : 'update';
  // The plugin still gives the version he took back from: only Update brings it, once every copy can be seen (TAKEN BACK).
  if (here.hash === item.seen) return back && asked.update && !changedHere(item, base, copies) ? 'update' : 'nothing';
  if (here.hash === item.hash) return 'same';
  // Keep mine keeps the current version, so nothing a tool holds stops it (KEEP MINE): it writes nothing.
  if (asked.keep) return 'keep';
  if (!changedHere(item, base, copies) || asked.replace) return 'update';
  // A plugin's item is never edited here at this row (let go above): only a copy that can't be seen now holds S back, till a read.
  if (plugin) return 'nothing';
  // Merge merges into the current version: a change a tool still holds (MERGE: a save landing, or settling) leaves it waiting.
  return asked.merge && !toolHoldsChange(item, copies) ? 'merge' : 'wait';
}

/**
 * Whether an item was changed here since it took `since` from its source (the header's CHANGED HERE): its current version is
 * not `since`, or a managed tool's copy holds a change (toolHoldsChange).
 */
export const changedHere = (item: LibraryItem, since: string | undefined, copies: Copies) => item.hash !== since || toolHoldsChange(item, copies);
/**
 * Whether a managed tool's copy (`copies`, as the plan reads them) holds an edit no pass has taken in yet (pendingEdits), or
 * can't be seen for sure where Central Knot applied it.
 */
function toolHoldsChange(item: LibraryItem, copies: Copies): boolean {
  const unseenWhereApplied = (Object.keys(copies) as HarnessId[]).some(tool => copies[tool]!.is === 'unseen' && item.applied[tool] !== undefined);
  return unseenWhereApplied || pendingEdits(plan(item, copies)).length > 0;
}
/**
 * Whether a plugin's item was changed here (A PLUGIN): its current version is not `base` (`seen`, or the version he took it back
 * to: takenBack), or a tool's copy holds an edit no pass has taken in. A copy that can't be seen for sure is no change here: it
 * lets nothing go.
 */
const editedHere = (item: LibraryItem, base: string | undefined, copies: Copies) => item.hash !== base || pendingEdits(plan(item, copies)).length > 0;
/**
 * Whether a plugin's item was taken back to a version its plugin gave earlier (A PLUGIN, TAKEN BACK): its current version is not
 * what the plugin last gave (`seen`), was made current again (Origin `made-current`), and an earlier entry of that content came
 * from `link`. The one place it is decided.
 */
const takenBack = (item: LibraryItem, link: string | undefined) => item.hash !== item.seen
  && item.versions[currentIndex(item)]?.from.how === 'made-current'
  && item.versions.some(version => version.hash === item.hash && version.from.how === 'source' && version.from.link === link);

/**
 * One read of a source as its table reads it (atlink.ts readOf makes it, the one place that decides what was read): the
 * source, its head commit's time (which a version it makes current is dated by), each name there by key with its content's
 * hash or why it can't be read, and whether it was read whole (the header).
 */
export interface SourceSeen {
  id: string; link: string; commitAt: string; whole: boolean; names: Map<string, { hash: string } | { unreadable: string }>;
  /**
   * The read is a plugin's (A PLUGIN): its On, which a name it makes arrives with, the tools that name is kept out of, the
   * tools its click brings its items into, which a name it takes is let into (TAKE), and whether a click on its Update read it
   * (`update`: TAKEN BACK).
   */
  plugin?: { on: boolean; outOf: HarnessId[]; into: HarnessId[]; update?: true };
}

/**
 * The table for one read, all at once: an answer for each name it holds and each item linked to the source (`items`: the
 * library's, deleted ones too), by key. `recorded`: the sources the home records now. `asked`: the keys a click on the source's
 * row asks for (Add on one held deleted, Replace, Merge or Keep mine on one whose version waits; a plugin's Use the plugin's), and what the managed tools hold of an item now.
 * The pass carries these out (librarypass.ts fromSourceStep), and the Sources page and each linked item's row say them
 * (sources.ts sourcesView, sourceFacts); their keys are the pass's scope.
 */
export function sourceAnswers(items: Record<string, LibraryItem>, read: SourceSeen, recorded: ReadonlySet<string>,
  asked: { bringBack?: ReadonlySet<string>; replace?: ReadonlySet<string>; merge?: ReadonlySet<string>; keep?: ReadonlySet<string>; take?: ReadonlySet<string>;
    copies?: (item: LibraryItem) => Copies } = {}): Map<string, SourceAnswer> {
  const linked = Object.values(items).filter(item => linkedTo(item, read, recorded) === 'this').map(item => item.key);
  return new Map([...new Set([...read.names.keys(), ...linked])].map(key => {
    const entry = read.names.get(key), item = items[key];
    const here: AtSource = !entry ? (read.whole ? 'gone' : 'unreadable') : 'hash' in entry ? { hash: entry.hash } : 'unreadable';
    const about: SourceAsked = { copies: item && asked.copies?.(item), bringBack: asked.bringBack?.has(key), replace: asked.replace?.has(key),
      merge: asked.merge?.has(key), keep: asked.keep?.has(key), plugin: !!read.plugin, take: asked.take?.has(key), link: read.link, update: read.plugin?.update };
    return [key, fromSource(item, here, linkedTo(item, read, recorded), about)];
  }));
}

/**
 * The recorded source that removed an item of `kind`, if one did (the header's REMOVED AT ITS SOURCE): the item is Off and
 * linked to none (`recorded`: every id an item can be linked to, sourcestore.ts recordedIds), it has a version from that
 * source's link since it last came in from a tool (fromLinkSinceTakeIn), and that source's last read of its kind doesn't hold
 * its name. `reads`: every source the home records, each with its last read's names and its kind (a read of another kind is
 * never one of the item's).
 */
export function removedBy<Read extends Pick<SourceSeen, 'id' | 'link' | 'names'> & { kind: ItemKind }>(item: LibraryItem, kind: ItemKind, reads: readonly Read[], recorded: ReadonlySet<string>) {
  if (item.on || item.deleted || linkedSource(item, recorded)) return undefined;
  return reads.find(read => read.kind === kind && !read.names.has(item.key) && fromLinkSinceTakeIn(item, read.link));
}

/**
 * Whether `name` is one a build before this one gave a plugin's root skill (the header's A PLUGIN, THE MOVE): the name of the
 * folder it read the plugin from (`folder`), or of its copy of the plugin's own repository, 24 hex digits (plugins.ts remoteCopyFolder).
 */
export const earlierRootName = (name: string, folder?: string) => name === folder || /^[0-9a-f]{24}$/.test(name);

/**
 * Whether one of an item's versions since it last came in from a tool (a take-in: `found` or `chosen`) came from this link: the
 * one place it is decided, for REMOVED AT ITS SOURCE (removedBy) and for the version a `link` records (librarypass.ts fromSourceStep).
 */
export function fromLinkSinceTakeIn(item: Pick<LibraryItem, 'versions'>, link: string): boolean {
  // `versions` is newest first: only those taken since the latest take-in count.
  const takenIn = item.versions.findIndex(version => version.from.how === 'found' || version.from.how === 'chosen');
  return (takenIn < 0 ? item.versions : item.versions.slice(0, takenIn)).some(version => version.from.link === link);
}

/** One path in a folder as Merge compares it (the header's MERGE): a file, by its bytes' hash and its executable bit, or a folder. */
export type PathIs = { sha256: string; exec: boolean } | 'folder';
/** What the merged version has at one path: a folder, or a file with one side's bytes or the line merge's, and one side's mode. */
export type Merged = 'folder' | { bytes: 'yours' | 'theirs' | 'line-merge'; mode: 'yours' | 'theirs' };

/**
 * The header's MERGE table, path by path, over three folders (each path to what is there): the base (`seen`), yours and the
 * source's (`theirs`). Answers what the merged version has at each path it keeps, and the paths that conflict (sorted); a file
 * both sides changed is `line-merge`, which the kind carries out and which is a conflict too where that fails.
 */
export function mergeFiles(base: Map<string, PathIs>, yours: Map<string, PathIs>, theirs: Map<string, PathIs>): { merged: Map<string, Merged>; conflicts: string[] } {
  const merged = new Map<string, Merged>(), conflicts: string[] = [];
  const same = (first?: PathIs, second?: PathIs) => JSON.stringify(first) === JSON.stringify(second);
  for (const path of [...new Set([...base.keys(), ...yours.keys(), ...theirs.keys()])].sort()) {
    const was = base.get(path), mine = yours.get(path), other = theirs.get(path);
    // Changed on one side only, or alike: that side's whole (gone on that side: nothing).
    if (same(mine, other) || same(mine, was) || same(other, was)) {
      const from = same(mine, was) && !same(mine, other) ? 'theirs' : 'yours', at = from === 'yours' ? mine : other;
      if (at) merged.set(path, at === 'folder' ? 'folder' : { bytes: from, mode: from });
      continue;
    }
    // Both changed it, differently: only a file on all three sides merges, its bytes and its executable bit apart.
    if (!was || was === 'folder' || !mine || mine === 'folder' || !other || other === 'folder') { conflicts.push(path); continue; }
    const bytes = mine.sha256 === other.sha256 || other.sha256 === was.sha256 ? 'yours' : mine.sha256 === was.sha256 ? 'theirs' : 'line-merge';
    merged.set(path, { bytes, mode: other.exec !== was.exec ? 'theirs' : 'yours' });
  }
  for (const path of [...merged.keys()]) for (let up = path.lastIndexOf('/'); up > 0; up = path.lastIndexOf('/', up - 1)) merged.set(path.slice(0, up), 'folder');
  return { merged, conflicts };
}

// ---------- Found ----------

/** One copy a found key has in a managed harness, as the take-in table reads it. */
export interface FoundCopy {
  harness: HarnessId; hash: string;
  /** Normalized on-disk location of the copy (`own` when omitted by unit tests). */
  where?: string;
  /** When it was last changed (ms); absent where a copy has no time of its own (an MCP entry). */
  at?: number;
  /** When its files alone were last changed (ms): a skill copy's (librarypass.ts Seen filesAt); latestCopy reads it. */
  filesAt?: number;
  /** That harness's own switch turns it off there (skillswitch.ts, mcpswitch.ts). */
  switchedOff?: true;
}
/** What the take-in table is told of a found key. */
export interface FoundKey {
  /** Its copies that can be read for sure, in the harnesses' order (librarypass.ts foundCopies). */
  copies: FoundCopy[];
  /** The record holds it deleted (a tombstone). */
  deleted: boolean;
  /** Provenance origins allowed to lift a switch-off aggregate Undo tombstone once cleanup is proved (librarypass.ts ruleUndoReady). */
  reentryFrom?: RuleUndoOrigin[];
  /** Why a copy a managed harness has is held back (librarypass.ts Disk.holdsBack): the key waits (the table's first row). */
  heldBack?: string;
}
/** Who asks to take a found key in: a click on its Add, or Synchronize everything. */
export type TakenBy = 'click' | 'rule';
/** Why a found key is left found (the header's FOUND table, one per row). */
export type LeftFound = 'held-back' | 'no-copy' | 'deleted' | 'switched-off' | 'settling' | 'choice-changed';
/**
 * The table's answer: take it in from this copy (`chosen`: the person chose it among copies that differ), wait for a choice of
 * copy (latestCopy's answer: the content changed last, which the question preselects, and the files' times that told it), or
 * leave it found.
 */
export type TakeInAnswer = { take: FoundCopy; chosen: boolean } | ({ wait: 'choice' } & LatestCopy) | { leave: LeftFound };

/**
 * The header's FOUND table, for one found key. `chosen`: the copy a click chose where copies differ, as the page saw it.
 * `settle`: the pass's clock and its settle window; the page's look has none (the window counts as passed).
 */
export function takeInAnswer(by: TakenBy, found: FoundKey, chosen?: { harness: HarnessId; hash?: string }, settle?: { clock: number; ms: number }): TakeInAnswer {
  const rule = by === 'rule', { copies } = found;
  if (found.heldBack) return { leave: 'held-back' };
  if (!copies.length) return { leave: 'no-copy' };
  const blockedDeleted = found.deleted && !found.reentryFrom?.some(origin => copies.some(copy => copy.harness === origin.harness && (copy.where ?? 'own') === origin.where));
  if (rule && blockedDeleted) return { leave: 'deleted' };
  if (rule && copies.every(copy => copy.switchedOff)) return { leave: 'switched-off' };
  if (rule && settle && copies.some(copy => copy.at !== undefined && Math.abs(settle.clock - copy.at) < settle.ms)) return { leave: 'settling' };
  const pick = chosen && copies.find(copy => copy.harness === chosen.harness);
  if (!rule && chosen && (!pick || (chosen.hash !== undefined && pick.hash !== chosen.hash))) return { leave: 'choice-changed' };
  const differ = new Set(copies.map(copy => copy.hash)).size > 1;
  if (differ && !pick) return { wait: 'choice', ...latestCopy(copies) };
  return { take: pick ?? copies[0], chosen: differ };
}

/**
 * Of a found key's copies that differ, the content changed last (`latest`, its hash), which the copy question preselects (its
 * main button) and first setup's "Use the latest for the rest" takes; none where it can't be told. A content was made when its
 * earliest copy was changed, so a copy that only carries it (written later) doesn't make it newer. None when a copy has no
 * time of its own (an MCP entry, whose time is its whole file's: "no dates to go by").
 * Contents changed less than a second before the last one tie with it (some file systems, and copies made by unpacking or
 * copying, keep a file's time only to the second). Of tied contents, the files' own times (`filesAt`) are compared the same way,
 * by content: a skill's folder takes the time it was made or unpacked, whatever its files'. The one they tell is the latest only
 * where its files are a second clear of every date its line is shown beside (another tied content's files' time, an older
 * content's own time), and then those dates go with it for the question's lines (`datedByFiles`). Only the tied are compared,
 * so an older content never wins by its files. None where a tied content has no such time (an agent's file), the files' times
 * tie too, or an older content was changed after the winner's files.
 * Known weakness: a copy Central Knot wrote carries the time of that write, not of the edit it holds; one written into a tool
 * that was behind, alone with its content, reads as changed then.
 * Not `plan`'s "latest wins", which is for an item already in the library: there two edits made in harnesses are ordered by
 * their times, a copy with no time counts as earlier than any, and a tie goes to the first harness (latestEdit); here a tie,
 * or a copy with no time, is no latest, and the person chooses.
 */
export function latestCopy(copies: readonly Pick<FoundCopy, 'hash' | 'at' | 'filesAt'>[]): LatestCopy {
  // When a content was made, by one of its times: its earliest copy's; NaN where a copy of it has no such time.
  const made = (hash: string, time: 'at' | 'filesAt') => {
    const times = copies.filter(copy => copy.hash === hash).map(copy => copy[time] ?? NaN);
    return Math.min(...times);
  };
  const contents = [...new Set(copies.map(copy => copy.hash))];
  if (contents.length < 2 || contents.some(hash => Number.isNaN(made(hash, 'at')))) return {};
  const last = Math.max(...contents.map(hash => made(hash, 'at')));
  const tied = contents.filter(hash => last - made(hash, 'at') < TIE_MS);
  if (tied.length === 1) return { latest: tied[0] };
  if (tied.some(hash => Number.isNaN(made(hash, 'filesAt')))) return {};
  const datedByFiles = Object.fromEntries(tied.map(hash => [hash, made(hash, 'filesAt')]));
  const [first] = tied.sort((one, other) => datedByFiles[other] - datedByFiles[one]);
  // Every other content's date as its line shows it: a tied one's files' time, an older one's own time.
  const others = contents.filter(hash => hash !== first).map(hash => (tied.includes(hash) ? datedByFiles[hash] : made(hash, 'at')));
  return datedByFiles[first] - Math.max(...others) >= TIE_MS ? { latest: first, datedByFiles } : {};
}
/**
 * latestCopy's answer: the content changed last, and where its files' time told it (the copies' times tied), each tied
 * content's files' time, by content (`datedByFiles`), which the question's lines say.
 */
export type LatestCopy = { latest?: string; datedByFiles?: Record<string, number> };
/** Two contents changed less than this apart are a tie for latestCopy, by their copies' times as by their files'. */
const TIE_MS = 1000;

// ---------- Versions ----------

/** Where a kind keeps its items: the adapter's store for one content, and its record's save. */
export interface Shelf<Content> {
  /** Stores a content under the item, by its hash. Storing the same content again changes nothing. */
  store(item: LibraryItem, hash: string, content: Content): Promise<void>;
  /** Saves the record that holds the item. */
  save(): Promise<void>;
}

/**
 * Keeps a content as a version of the item without making it current (a copy that gave way). Stored, recorded and saved
 * before it returns, so the caller may then write over or remove the file it came from. A content the item has already is
 * stored again (harmless) and not listed twice.
 */
export async function keepVersion<Content>(shelf: Shelf<Content>, item: LibraryItem, version: Version, content: Content): Promise<void> {
  await shelf.store(item, version.hash, content);
  if (!item.versions.some(known => known.hash === version.hash)) item.versions = [version, ...item.versions];
  await shelf.save();
}

/**
 * The one way an item's current version changes: an edit taken in, a found copy taken in, Pull, a source's update, Replace or
 * Merge, or an earlier version made current. The content is stored, the version recorded and the record saved before it returns: only then may any harness
 * be written or removed. Always a new entry in `versions`, so the list says when each content was current.
 */
export async function setCurrent<Content>(shelf: Shelf<Content>, item: LibraryItem, version: Version, content: Content): Promise<void> {
  await shelf.store(item, version.hash, content);
  item.versions = [version, ...item.versions];
  item.hash = version.hash;
  await shelf.save();
}

// ---------- Carrying a plan out ----------

/**
 * What carryOut is given to act with, besides keeping contents (Shelf). The pass builds it for each item from the kind's
 * contract (librarypass.ts syncItem and Kind); no kind implements it itself. It only acts and answers: what is applied in each
 * harness (`applied`) is noted by carryOut alone, from what `write` and `remove` answer — with one exception: on a refused
 * give-back, `remove` releases `item.applied[harness]` and saves at once so later passes leave that tool's copy alone instead
 * of retrying.
 */
export interface Hands<Content> extends Shelf<Content> {
  /** A copy `plan` saw present in a harness: its content, by hash, and when it was last changed (ms; absent: no time of its own). */
  copy(harness: HarnessId): { hash: string; at?: number; content: Content };
  /** Keeps each harness's own part as it is now (`own`), before anything is written or removed. */
  keepOwn(): Promise<void>;
  /** Tells History what is about to be done, before anything is saved (carryOut says why). */
  log(): Promise<void>;
  /** Writes the current version into one harness (its own part kept as written). True when the harness has it now. */
  write(harness: HarnessId): Promise<boolean>;
  /**
   * Removes one harness's copy. True when it is gone; or, for an Undo that gives the harness its own copy back instead
   * (librarypass.ts giveBackCopy), true when that copy is there — when that write is refused, `remove` releases
   * `item.applied[harness]` and saves at once so later passes leave that tool's copy alone instead of retrying, then returns false.
   */
  remove(harness: HarnessId): Promise<boolean>;
}

/**
 * Carries out one item's plan in the model's order; the pass calls this for every item of every kind, and nothing else orders
 * these steps. Answers the harnesses whose write or removal was held (left undone this time: the next pass tries again, except
 * on a refused give-back where `remove` releases `item.applied[harness]` and saves so later passes leave that tool's copy alone),
 * so the pass can take them out of what History was told first (librarypass.ts untell). The order holds for this item: a pass
 * that carries out several saves the whole record each time (Shelf.save), so another item's save can carry this one's click
 * to disk before this item's History is told. The pass covers what that
 * leaves (librarypass.ts deletionsTold: a deleted item with no entry gets one).
 * - History first: an entry whose change never lands offers nothing (every action is worked out from the item as it is),
 *   while a change on record with no entry could leave a deleted item with no Restore.
 * - Version second: each content about to give way is kept, the edit taken in is made current, the item turns Off where a
 *   copy was deleted by hand, each harness's own part is kept, what each harness holds is noted, and the record is saved.
 * - Disk last: the writes, then the removals (a crash in between leaves the item in a harness too many, never too few). Each
 *   removal is saved at once: one not on record would read, after a crash, as a copy deleted by hand.
 */
export async function carryOut<Content>(item: LibraryItem, made: Plan, hands: Hands<Content>): Promise<HarnessId[]> {
  const versionOf = (harness: HarnessId, from: Origin) => {
    const copy = hands.copy(harness);
    return [{ hash: copy.hash, at: versionAt(copy.at), from }, copy.content] as const;
  };
  await hands.log();
  for (const { harness, from } of made.keep) await keepVersion(hands, item, ...versionOf(harness, from));
  if (made.takeIn) {
    await setCurrent(hands, item, ...versionOf(made.takeIn, { how: 'edited', harness: made.takeIn }));
    delete item.stagedByPutOnly;
  }
  if (made.turnedOffBy) item.on = false;
  await hands.keepOwn();
  for (const harness of made.current) {
    item.applied[harness] = item.hash;
    delete item.stagedByPutOnly;
  }
  for (const harness of made.forget) delete item.applied[harness];
  if (made.throughShared) item.throughShared = made.throughShared; else delete item.throughShared;
  await hands.save();
  const held: HarnessId[] = [];
  for (const harness of made.write) {
    if (await hands.write(harness)) {
      item.applied[harness] = item.hash;
      delete item.stagedByPutOnly;
    } else held.push(harness);
  }
  for (const harness of made.remove) {
    if (!(await hands.remove(harness))) { held.push(harness); continue; }
    delete item.applied[harness];
    await hands.save();
  }
  return held;
}
