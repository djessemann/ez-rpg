# ez-rpg guide

How to make a game with ez-rpg. No code needed.

Open it here: https://djessemann.github.io/ez-rpg/

It works best on an iPad turned sideways or on a laptop: the map or drawing
is on the left and the controls are on the right. It also works on a phone,
in one column. Your work saves itself in the browser as you go.

---

## The big idea

You make a game by drawing it and filling in boxes. When you're done, ez-rpg
turns it into a real NES game file (a `.nes` ROM). That file runs in any NES
emulator, and on a real NES with a flash cart.

The app has seven tabs along the top:

| tab | what it's for |
|---|---|
| **map** | paint the world, place people and events, pick where the hero starts |
| **art** | draw map tiles and characters, choose colors |
| **party** | name your 3 heroes, pick their classes, looks and stats |
| **enemies** | draw enemies and give them stats |
| **items** | healing items, gear, key items, starting gold and items |
| **music** | import songs from nes-tracker and pick where each one plays |
| **play** | play your game right now, on the page |
| **game** | name your game, export it, save or open project files |

When you first open the app, you get a sample game: a village, a house, a
shed and a big field. The people in it show off the main tools: a kid who
says something new each time you talk (a counter), a person in the field
who asks yes/no and remembers your answer (switches and pages), a sister
who walks around before she talks (move person), a shop (top left of the
village), an inn (right side) and a soldier who starts a practice battle.
The shed in the village is locked: its key is in a chest at the west end
of the field path, and inside the shed there's a SWORD. The shed door
shows how to make a locked door: three pages on a step-on trigger (no key:
a message, then "move person" sends the hero back; "when the party has" the
key: it opens; after that, a switch makes it a plain doorway). The
journal keeper (top right of the village) saves the game. The hermit at the
north end of the field's east road is the last fight (running away not
allowed), and beating them plays the ending. The title screen's picture
is its own map, "title picture". It has music too: songs for the title
screen, the village (its house and shed keep the same song), the field,
battles, winning, leveling up and the inn. Play it, then open each
person in the map tab to see how they're built. That's the fastest way to
learn.

---

## Quick start (10 minutes)

1. Go to **play**. Walk around with the arrow buttons. Face a person and
   press **A** to talk.
2. Go to **map**. Pick a grass or wall tile under the map and paint with your
   finger or mouse.
3. Switch the map tool to **people + events**. Tap an empty spot, then tap
   **+ person**. Type what they say.
4. Go back to **play**. Your change is already in the game.
5. Go to **game** and tap **download .nes rom**. That's your game.

---

## Map tab

### Picking a map

The menu at the top picks which map you're working on.

- **+ map** adds a new, empty map.
- **rename** changes its name. Only you see map names.
- **delete** removes it. You can't delete the map the game starts on, or a
  map that a door still leads to. Fix those first.

### Map music

**music** under the size picks the song that plays on this map (import
songs in the music tab first). Same as picking it in the music tab.

### Map size

A new map is one screen: 16 tiles across and 15 tiles down. To make it
bigger, type a new width and height next to **size** and tap **resize**.
Maps can be up to 128 x 128, so one map can hold a whole world, like the
original Dragon Quest overworld. In the game, the screen scrolls as the hero
walks.

Growing a map adds space on the right and bottom, filled with your first
walkable tile. Shrinking cuts off the right and bottom. People and events in
the cut-off part are deleted (it asks first). It won't cut off the spot
where the hero starts or where a door leads; move those first. Resizing
clears undo.

### Moving around a big map

- **zoom −**, **fit** and **zoom +** under the map. **fit** shows the whole
  map at once.
- On iPad: two fingers drag the map around, and pinch to zoom. One finger
  paints. If you put a second finger down mid-stroke, that stroke is
  cancelled, so panning never leaves stray paint.
- On a laptop: scroll to move around. Hold Ctrl (Cmd on a Mac) and scroll
  to zoom.
- With a mouse, the spot under the pointer (like "12, 30") shows next to
  the zoom buttons. Handy for doors.

### The five tools

**paint** — Pick a tile from the list under the map, then draw. Some tiles
are **solid** (the hero can't walk through them, like walls and trees) and
some are **walkable** (grass, floors). The hint under the tiles tells you
which one you're holding. To change a tile's look or whether it's solid, use
the **art** tab.

**people + events** — Tap a spot on the map:

- If it's empty, you can add one of four things:
  - **+ person**: someone who talks when you face them and press A.
  - **+ step-on trigger**: something that happens when you walk onto that
    spot. Use these for doors and stairs.
  - **+ sign**: invisible, but talks when you face it and press A. Use these
    for signs, bookshelves, pots, anything you can "read" or "check."
  - **+ chest**: gives an item once, then stays open and empty. It's a
    normal event with two pages, and it makes its own switch to remember
    it was opened. Pick the item in its "give item" step, or change it to
    give gold instead. It starts with the chest sound. It uses the
    characters named "chest" and "open chest" as its looks.
- If something's already there, tap it to edit it.
- **common events** (at the top, next to *on this map*): lists of steps
  that many people can share, like an inn, a healer or a long speech.
  **+ new** makes one; give it steps the same way as an event. Then add the
  step **run common event** to anyone who should do it. Change the common
  event once and everyone who runs it changes. **edit it** on that step
  jumps to it. A common event can run another one (up to 4 deep), but never
  itself. A step that gives up (not enough gold, no room for an item)
  stops everything, not just the common event. Its "move person" can only
  move the hero or whoever ran it. You can't delete one that's still run
  somewhere; the message says where.

**battles** — Where enemies attack at random while you walk. Pick one:

- **off**: no random battles (towns, houses).
- **whole map**: one battle zone everywhere on the map.
- **by area**: paint zones onto the map in squares of 8 by 8 tiles. Pick a
  zone (or **no battles**) under "paint with", then tap or drag. Each square
  shows its zone's number; dark squares have no battles. Undo works here.

Set up the zones themselves (which enemies, how often) in the enemies tab.

**start** — Tap where the hero should start the game, and pick which way
they face.

**ship + airship** — Each game can have one ship and one airship. Pick
**ship** or **airship** at the top, then tap the map to put it there (tap
again to move it).

- **looks like**: the character drawn for it. The sample game has looks
  named "ship" and "airship", and a new vehicle picks those.
- **there**: *from the start*, or *once a switch is on* (for example, after
  someone gives you the ship).
- **go there** jumps to its map; **remove** takes it out of the game.
- The ship: walk onto it to board. It sails over tiles marked **ship can
  sail** (art tab). Step onto walkable land to get off; the ship waits there.
- The airship: walk onto it to board. It flies over everything. Press A to
  land, on tiles marked **airship can land**.
- A vehicle never leaves its map, so put it on your world map. It counts as
  one of the map's people and events, and its look counts toward the map's
  5 looks. While you ride, the rest of the party hides, and the game saves
  that you're aboard.

### Undo

Made a mistake while drawing? Tap **undo** under the map. **redo** puts it
back. On a keyboard, Ctrl+Z (Cmd+Z on a Mac) undoes and Shift+Ctrl+Z redoes.

Undo works for drawing only: painting the map and drawing tiles,
characters and enemies. It doesn't undo settings, or adding and deleting things. (Those
ask "are you sure?" first, in a box over the page: tap the button to go ahead,
or **cancel**, Esc, or tap outside the box to keep things as they are.) Undo remembers your last 100 strokes, and jumps
to where each one happened so you can see what changed.

### Editing a person or event

Every person or event has these settings:

- **starts when**: *you talk to it* (face it and press A) or *you step on it*.
- **looks like**: pick a character, or *nothing (invisible)*. People you can
  see block the way, so you can't step on them. Use "you talk to it" for
  them. Each map can use 5 different looks (3 more are kept for your party
  of 3). Lots of people can share one look, like a row of guards. The panel
  shows how many looks the map uses, and the art tab shows which maps use
  each character.
- **then do this**: a list of things that happen, in order. Add them with
  the buttons:
  - **+ show text**: a message box. Text wraps on its own. Leave a blank
    line to make the player press a button before the next part shows.
  - **+ go to map**: moves the hero to a map and a spot (x across, y down).
    This is how doors work.
  - **+ set switch**: turns a switch on or off (see "Switches" below).
  - **+ change counter**: sets a counter to a number, or adds or subtracts
    (see "Counters" below).
  - **+ ask yes/no**: shows a question with YES and NO next to it. Yes turns
    the switch you pick on; no (or B) turns it off. To react to the answer,
    add a page that checks that switch.
  - **+ move person**: someone walks a path you set with the arrow buttons,
    one tile per tap (up to 16). Pick *this person*, *the hero*, or anyone
    else on the map. They walk through anything and stop at the map's
    edge. People stay where they end up until you leave the map.
  - **+ wait**: pauses for half a second up to 5 seconds.
  - **+ fade**: fades the screen out to black, or back in. It stays dark
    through a "go to map" until you fade back in, which is how you make a
    scene change. If an event ends while dark, it fades back in by itself.
  - **+ give item**: gives an item to the first member with room, and says
    who got it ("ARIN gets HERB."). If no one has room, it says so and the
    rest of the steps are skipped.
  - **+ take item**: takes an item from whoever has it. If no one does, the
    rest of the steps are skipped. Use it for keys that get used up.
  - **+ gold**: gives gold ("The party gets 50 gold.") or takes it. Taking
    more than the party has skips the rest of the steps, so you can make
    someone ask for money.
  - **+ shop**: a shop that sells up to 8 items (prices come from the
    items tab). Players pick **BUY**, **SELL** or **LEAVE**. Buying asks
    who carries it, and offers to put gear on. They can sell anything but
    key items, for half the price. The steps after the shop happen when
    they leave, so a "show text" after it can say "Come again!".
  - **+ inn**: asks "A night is 10 gold. Will you stay?" (you set the
    price). Staying brings everyone back to full HP and MP, even someone
    who's down. If they say no or can't pay, the rest of the steps are
    skipped, so put "Good morning!" after the inn step.
  - **+ save game**: asks "Save in which log?" and shows 3 logs (save
    slots). The player picks one, or presses B to skip saving. The next
    steps run either way, so a "show text" after it can say "Good luck!".
    Give it to a king, a priest, or a glowing spot on the floor.
  - **+ game over**: fades to black and shows GAME OVER, then goes back to
    the last save (or the title screen if they never saved). For a wrong
    choice or a trap.
  - **+ the end**: the ending. Write the ending text; it fades to black and
    shows it in the middle of the screen, 3 lines at a time (a blank line
    starts a new page), then THE END. Pressing A goes back to the title
    screen. Put it on the last thing the player does, like talking to the
    king after the final boss.
  - **+ play song**: starts a song (from the music tab), over and over,
    until the party goes to another map; then that map's song plays.
    **none (quiet)** stops the music. For a scary moment or a boss.
  - **+ play fanfare**: plays a song once and waits for it to end before
    the next step, like a jingle for finding a treasure. Then the song
    from before starts again.
  - **+ play sound effect**: plays one of the built-in sounds (door,
    stairs, chest and so on) and goes straight on to the next step. Put
    **door** before a **go to map** into a house. Tap **play** to hear it.
  - **+ start battle**: the party fights an enemy group (make enemies and
    groups in the enemies tab first). If they win or run away, the next
    steps happen. Set **running away** to **not allowed** for a boss, so
    the next steps only happen after a win. If everyone falls, what
    happens is the **after losing** setting in the game tab. (Random
    battles are set with the battles tool.)
  - Use **up**, **down** and **x** to reorder or remove steps.

Tip: to find the x and y of a spot for "go to map," switch to that map and
tap an empty spot with the people + events tool. It shows "empty spot x, y."
Top left is 0, 0. With a mouse, just point at the spot.

### Pages: making things change

An event can have more than one **page**. Each page can have its own
condition, look, and steps. The game uses **the last page whose condition is
true**.

Example: a guard blocks a bridge until you talk to the king.

- Page 1 (always): the guard says "The king hasn't let you pass."
- Page 2 (when switch "king said yes" is on): the guard is invisible and
  says nothing. Now the way is open.

Use **+ page** to add one (it copies the current page so you can tweak it).
Under **use this page** there are three settings:

- a switch: *no switch needed*, *when switch is on*, or *when switch is off*.
- a counter: *no counter needed*, or *when counter is at least* a number.
- an item: *no item needed*, or *when the party has* an item. Anyone in
  the party can be carrying it.

If you use more than one, all of them have to be true. A page with none is
always ready.

Example: a locked door. Page 1: a door look, says "It's locked." Page 2
(when the party has OLD KEY): says "The key fits!", then **take item**
OLD KEY and **set switch** "door open". Page 3 (when switch "door open" is
on): invisible, so you can walk through.

---

## Switches

A switch is a yes/no memory. It remembers that something happened: "got the
key," "talked to the king," "opened the chest."

- Make one from any event: pick **+ new switch…** in a switch menu and give
  it a name.
- Turn it on or off with the **+ set switch** step.
- Use it in a page's **use this page** setting to change what happens later.
- Rename switches in the **game** tab.

You can have up to 128 switches. All switches start off when the game starts.

## Counters

A counter is a number from 0 to 255 that remembers *how many*: "times
talked to the guard," "monsters beaten," "steps on the bridge."

- Make one from any event: pick **+ new counter…** in a counter menu.
- Change it with the **+ change counter** step: *set to*, *add* or
  *subtract*. It never goes below 0 or above 255.
- Use it in a page's **use this page** setting: *when counter is at least*
  3, for example.
- Rename counters in the **game** tab.

You can have up to 16 counters. They all start at 0.

---

## Art tab

The art tab has three parts: **map tiles**, **characters**, and **palettes**.

### NES color rules (the short version)

The NES has strict color rules. ez-rpg builds them in, so you can't break
them by accident:

- Every map tile and every character uses **one palette of 4 colors**.
- There are 4 map palettes and 4 character palettes.
- In character palettes, the first color is always **see-through**.
- In map palettes, the first color is the **backdrop**, and it's the same
  in all four map palettes. Change it in one, and it changes in all.

### Map tiles

Each map tile is 16x16 pixels.

- Tap a tile to edit it. **+ new**, **duplicate**, and **delete** are under
  the list. Deleting a tile turns every spot that used it into the first
  tile.
- Pick its **palette**, and set it to **walkable** or **solid**.
- **ship can sail**: the ship can move over it. Turn it on for water (which
  is usually also solid, so people can't walk on it).
- **airship can land**: the airship can set down on it. Turn it on for
  grass and paths, not for towns, mountains or water.
- Pick a color, then draw (see "Drawing tools" below).

### Drawing tools

Map tiles, characters and enemy pictures all use the same tools, the same
ones as nesprite. They're under the drawing:

- **pencil** (key B): draws with the color you picked.
- **eraser** (key E): draws with the first color: see-through on a
  character, the backdrop on a tile, black on an enemy.
- **fill** (key G): fills the area you tap.
- **lasso** (key L): draw a loop around some pixels to pick them up, then
  drag them somewhere else. They stay picked up, so you can drag them again.
  Pick another tool when you're done.
- **flip ↔** and **flip ↕**: mirror the whole drawing.
- **clear**: wipes the drawing.
- **grid**: shows or hides the lines between pixels.

Keys 0 to 3 pick a color. Tap **undo** or **redo** under the drawing to fix
a mistake; every tool can be undone.

The faint lines in the middle split the tile into four 8x8 quarters. When two
tiles share an identical quarter, the game stores it once. Reusing quarters
saves space (see "Limits" below).

### Bringing in a picture

Already drew something in another app? Tap **import picture** (on a map
tile, a character frame or an enemy) and pick a PNG. You always see the
picture as it is now next to how it will look, and nothing changes until you
tap **replace**. Undo puts it back, colors included.

- Pixel art saved bigger (each pixel drawn as a 2x2, 4x4... block) is shrunk
  back to 1 pixel per pixel.
- Each color becomes the closest one you can use.
  - **Map tiles:** the closest of a map palette. The one that fits best is
    picked for you; tap another to compare.
  - **Characters:** the closest of the character's palette.
  - **Enemies:** **its own** finds the 3 NES colors closest to the picture
    (plus black). **keep these** uses the enemy's colors as they are.
- For characters and enemies, if the picture has no see-through pixels, the
  color in its top-left corner counts as the background and is left empty.
- A picture of a different size is centered. Bigger ones lose their edges,
  so for enemies, make the enemy big first if it needs the room.

**import tile sheet** (map tiles) takes a picture with many 16x16 tiles side
by side and adds each one as a new map tile. Empty spots and repeats,
including tiles you already have, are skipped. Each tile gets the map
palette that fits it best.

### The library

Don't want to draw everything yourself? Tap **library** under the map tiles
or the characters. Tap a thing to add a copy to your game, then change it
as you like.

- **Map tiles:** bush, pine, mountain, hills, sand, marsh, bridge, cave,
  castle, town, stairs, wood floor, counter, carpet, pillar, tall grass.
  Walkable or solid, ship and airship are already set.
- **Characters:** king, princess, priest, merchant, dog, with all their
  walking steps.
- A copy uses your palette closest to its colors. If you changed your
  palettes, it can look a little different than in the library.
- The usual limits apply: if a tile would go over the 8x8 piece budget, it
  isn't added and a message says so.

The enemies tab and the music tab have a **library** too.

### Characters

Each character is 16x16 pixels with 3 colors plus see-through. Party members
get their looks from their class (see "Party tab" below); a look a class
uses can't be deleted. Under each character it says which classes and maps
use it.

- Each character faces 4 ways (down, up, left, right), and each way has
  **2 steps** that swap as they walk. All 8 are shown under **frames**: tap
  one to draw it. The heading above the colors says which one you're drawing.
- **walking** shows it in motion: the big box walks the character in a loop
  (right, down, left, up) on the ground where the hero starts, at the game's
  speed. The 4 small boxes step in place, one per direction.
- Shortcuts that save a lot of drawing:
  - **copy this frame to…**: pick any other frame to copy this drawing into.
  - **mirror this frame to…**: the same, but flipped left-to-right. Mirror
    down step 1 into down step 2 for a walk cycle from one drawing.
  - **mirror both left steps into right** (shown on left and right): draw the
    left-facing poses once and flip them for the right.
  After a copy or mirror you're taken to the frame that changed. Undo puts
  it back.

### Palettes

Tap a color box, then tap a color in the NES color grid to change it. The
grid has 4 rows, dark to pale. Each row starts with a gray (black, dark gray,
light gray, white), then the 12 hues in the same order, so a color's darker
and paler versions sit straight above and below it. Enemy colors use the same
grid.

Text boxes in the game use **map palette 1**: the backdrop color for the box,
and its last color for the letters. Keep those two colors far apart so text
is easy to read.

---

## Music tab

Songs are made in **nes-tracker** (the music app that goes with ez-rpg),
not here.

1. In nes-tracker, make a song and tap **save**. You get a `.json` file.
2. Here, tap **+ import song** and pick that file. You can pick several.
   Or tap **library** for ready-made songs (castle, cave, boss, shrine):
   **play** to listen, **+ add** to put one in your game.
3. Under **where songs play**, pick songs for the game's moments, and
   under **maps**, a song for each map:
   - **title screen**
   - **battle**: during fights. None: the map's song keeps playing.
   - **winning a battle**: plays once when the enemies are beaten.
   - **level up**: plays once when someone reaches a new level; the
     message waits for it.
   - **inn**: plays once while the party sleeps.
   - **game over** and **the end** (with the ending text).

Tap **play** on a song to hear it (it shows which part is playing), and
**stop** to stop. It sounds just like nes-tracker. Leaving the music tab
stops it too.

Each song shows how many parts it has, how long it is and where it plays.
Rename it in its box. To change a song, change it in nes-tracker, save
again, then tap **update** on the song here and pick the new file: it
keeps its name and everywhere it plays. **delete** removes it; maps that
played it go quiet.

**save file** saves a song as a nes-tracker file. Use it to change the
songs that came with the sample game: save the file, open it in
nes-tracker, change it, save, then tap **update** here and pick it.

Map songs play over and over. Walking to another map with the same song
keeps it playing without a break; a different song starts from its
beginning. A map with no song is quiet. After a battle or a fanfare, the
map's song starts again from the top. The game plays songs exactly as nes-tracker
does.

### Sound effects

The music tab lists the game's built-in sound effects. Tap **play** to
hear one. The game plays most of them by itself: menu move and menu pick
in menus, bump when walking into a wall or a person, and hit, hurt, miss,
spell, heal, enemy defeated and run away in battles, coins in shops. Door,
stairs and chest only play where you add a **play sound effect** step. A
new chest starts with the chest sound. A sound borrows one part of the
song for a moment; the song keeps going.

## Play tab

Plays your game in an NES emulator right on the page. It's the same game
file you'd export, so what you see is what you get.

| control | touch | keyboard |
|---|---|---|
| walk | arrow pad | arrow keys |
| talk, next page (A) | **A** | X |
| B | **B** | Z |
| menu (Start) | **start** | Enter |

The game starts on the **title screen**: your game's name and **NEW
GAME**. Once something is saved, **CONTINUE** shows up too. It lists the 3
logs (the leader's name and level, or EMPTY); pick one to carry on from
where it was saved.

Start opens the menu (B or Start backs out):

- **ITEM**: pick whose items, then an item, then **USE**, **GIVE** or
  **DROP**. Healing items ask who to use them on. Give moves an item to
  someone with room. Key items can't be dropped. Worn gear shows an **E**.
- **SPELL**: pick who casts, then a healing spell they know (with its MP
  cost), then who it's for. Spells that hurt enemies only work in battle.
  Someone who's down can't cast, and can't be healed by spells or items.
- **EQUIP**: pick someone to see their gear (E = worn) and their attack
  and defense. Pick a piece to put it on (it swaps out what they wore of
  the same kind) or take it off. Some classes can't wear some gear.
- **STATUS**: everyone's level, HP and MP (now / most), attack (strength
  plus weapon), agility, defense (with armor, shield and helmet) and XP,
  and the party's gold.

Your party of 3 walks in a line behind the leader. After a door they start
stacked on the leader's spot and spread out as you walk.

Tap **restart** to start over from the title screen. Saved games stay in
this browser, so restart works like switching the game off and on, and
**CONTINUE** brings your save back. **erase saves** empties all 3 logs.
**sound** turns the game's sound on or off (tap the screen or a button
once if you don't hear anything: browsers wait for a tap).

**Test tools** (only in the play tab, never in the exported game):

- **max stats**: everyone jumps to level 30 with their class's level 30
  stats and every spell they'd know by then, with full HP and MP. Members
  who were down get back up. Handy for testing a far-off area or a boss
  without grinding.
- **heal**: everyone back to full HP and MP, even someone who's down.
- **+ 1000 gold**: for testing shops and inns.
- **walk through walls**: walk through anything (walls, water, people),
  but not off the map. Tap again to turn it off.
- **no random battles**: walk anywhere without being stopped.
- **go**: pick a map and a spot (x, y), then **go**. The hero jumps there as
  soon as they're free to walk (not in the middle of talking, a menu or a
  battle).
- **switches**: every switch in your game, lit when it's on. Tap one to flip
  it; people and events change right away. They also light up as the game
  turns them on, so you can watch your story's switches as you play.

**restart** puts everything back.

If something in your project is broken, the play tab shows a message instead
of the game. It tells you what to fix.

---

## Party tab

Your party is always **3** people. The first one leads; the other two walk
behind in order.

- **party** (left): each member's **name** (up to 8 letters, shown in menus),
  **class** and starting **level**. Their stats at that level show below.
- **leveling** (left): how much XP it takes to reach **level 2** and
  **level 30** (the top). The levels in between follow a curve that gets
  steeper, like Dragon Quest's; the graph shows it. Everyone uses the same
  curve. Compare it with the XP your enemies give: if a fight gives 8 XP
  and level 10 needs 1278, that's about 160 fights.
- **classes** (right): up to 8. A class is a kind of fighter, like
  "soldier" or "mage". Pick its **look**: the character it walks around as.
  Draw new looks in the art tab first. Then set its **HP**, **MP**,
  **strength** (how hard they hit), **agility** (how soon they act) and
  **defense** (how little they get hurt) at **level 1** and at **level
  30**. Each level in between adds an even share. Stats never go down.

- **spells** (left): up to 32. Each has a **name**, does **damage** (to
  enemies) or **heals** (your party), hits **one** or **all**, has a
  **power** and an **MP** cost. Each cast does between 3/4 of the power and
  all of it. Defense doesn't block spells. The line under each spell says
  what it does in words.
- Each class **learns** up to 6 spells, each at a level you pick. Members
  know every spell their class learns at or below their level.

You can't delete a class someone in the party has, or the last class.
Deleting a spell takes it away from the classes and enemies that use it.
Spells can only be cast in battle for now.

---

## Enemies tab

Enemies are what your party fights.

- **+ small** makes a 48x48 enemy, **+ big** an 80x80 one. You can switch
  sizes later (going small cuts off the right and bottom).
- **library** has ready-made enemies (HORNHOP, WISP, BONEMAN). Tap one to
  add a copy with its colors and starting stats, then put it in a group.
- Draw the picture on the left. Black is the background and the outline.
  The 3 **colors** are yours to pick: tap a box, then a color.
- **stats**: HP, attack, defense, agility, and the XP and gold the party
  gets for winning.
- **spell**: an enemy can cast one spell **sometimes** (1 turn in 4),
  **often** (2 in 4) or **mostly** (3 in 4). Enemies never run out of MP.
- Under the size, two bars show the picture's budget. **this picture's
  pieces** counts its different 8x8 squares (empty and repeated ones are
  free). **with the others in group N** counts its fullest group: everyone
  in a group shares 128 pieces in battle. A stroke or import that would pass
  128 is dropped, with a message saying which group is full.

### Enemy groups

A battle is against a group, not a single enemy. Groups are listed under
the enemy you're editing.

- **+ group** makes a group with the enemy you're editing.
- **+ add enemy** puts another enemy in. A group fits 4 small or 2 big
  enemies (or 1 big and 2 small), of up to 3 different kinds. "room" shows
  how full it is.
- Tap an enemy in the group to take it out.
- The black strip shows how they'll stand in battle.

### Battle zones

A zone is a kind of place where enemies attack as you walk, like "meadow"
or "cave". Zones are listed under the groups.

- **+ zone** makes one. Give it a name.
- **how often**: **rarely** (about 1 battle every 32 steps), **sometimes**
  (every 16) or **often** (every 8). It's random, so it varies.
- **+ add group** adds an enemy group the zone can send, up to 8. Each
  battle is one of them, picked at random. Add a group twice to make it
  come up more.
- Put zones on maps with the map tab's **battles** tool.
- **try it** (under a zone's groups) plays battles for you, with the
  game's real rules, to help balance:
  - **party at level N**, then **fight 300 times**: how often the party
    wins here at that level, fresh from an inn, how many rounds a win takes
    and how much HP it costs.
  - **level up here to N**, then **count battles**: starting from your
    party's starting levels, how many battles here until the leader
    reaches that level, how many inn rests and lost battles that takes,
    and the gold they'd find.
  - The party plays simply (heals when someone is low, fights otherwise)
    and wears only its starting gear, so a real player does a bit better.

The sample's field has a meadow near the village (TOADCAPs and BATLINGs)
and wilds farther out (more BATLINGs and the big OGRE).

### Battles

The screen shows each member's HP, MP and level at the top, the enemies in
the middle, and messages at the bottom. Each member picks **FIGHT** (then
which enemy, if there's more than one; B goes back), **SPELL** (then which
spell and, if it's for one, who), **ITEM** (a healing item they carry, then
who it's for) or **RUN**. When the
same enemy appears twice, they're called A and B. Then everyone acts, fastest (highest agility) first. Running away
works most of the time. HP stays down after a battle: heal with items,
spells (SPELL in the menu) or an inn.
After a win, anyone with enough XP levels up: the message says their new
level and what went up, and their HP and MP rise by as much as the max.
Losing ("All have fallen.") follows the **after losing** setting in the
game tab.

---

## Items tab

- **items**: up to 64. Each one has a name (up to 8 letters) and a kind:
  - **heals HP** or **heals MP**: heals one member by about its power (a
    random amount between 3/4 of it and all of it), then it's used up.
    It can't help someone who's down.
  - **weapon**: adds its power to attack while worn.
  - **armor**, **shield**, **helmet**: add their power to defense while
    worn. Each member wears one of each, plus one weapon.
  - **who can wear it** (gear only): tap a class to switch it off or on.
  - **key item**: can't be used up, dropped or sold. Events check for it
    with "when the party has" on a page.
  - **price**: what it costs in shops. Shops buy it back for half.
- **starting gold**: what the party has when the game starts.
- **starting items**: what each member carries at the start, up to 8 each.
  Gear they start with is worn from the start, if their class can wear it
  (the first piece of each kind).

Deleting an item takes it out of the starting items. If an event gives,
takes or checks for it, change that event first.

---

## Game tab

- **title**: your game's name. The title screen shows the first 24
  letters. It's also used for the file names.
- **title screen**: what's behind the title.
  - **picture**: **none (black)**, or one of your maps. Tap **+ new
    picture** to make a one-screen map for it, or **paint it** to open the
    one you picked. Only its top-left screen shows, and no people.
    In the map tab, dashed boxes show where the game's name, the menu and
    the list of saved games will cover it.
  - **game name**: **show** or **hide** the name (hide it if your picture
    already has the name painted in).
- **after losing**: what happens when everyone falls in battle.
  - **wake up, lose half the gold** (like Dragon Quest): the party wakes up
    where they last saved (or at the start) with full HP and MP and half
    their gold. They keep their levels, items and everything else.
  - **game over, back to the last save**: GAME OVER, then the game goes
    back to the last save, and everything since then is lost. If they
    never saved, it goes to the title screen.
- **export**: tap **download .nes rom** to get your game file. The meters
  show how much space you've used.
- **switches** and **counters**: rename them here.
- **project file**:
  - **save to file** downloads your project as a `.ezrpg.json` file. Do this
    to back up your work or move it to another device.
  - **open file** loads a project file. This replaces what's open now.
  - **new project** starts over with the sample game. Save first if you
    want to keep your current one.

### Where your work is saved

Your project saves in this browser automatically. That means:

- It's still there when you come back on the same device and browser.
- It's **not** on your other devices. Use **save to file** and **open file**
  to move it.
- Clearing your browser data deletes it. Save to a file now and then.

---

## Playing your exported game

The `.nes` file works in:

- **Phone**: Delta (iPhone), or any NES emulator on Android.
- **Computer**: Mesen or FCEUX.
- **Real NES**: copy it to a flash cart, like an Everdrive.

Saved games are kept by the emulator (or the flash cart) in a `.sav` file
next to the game, like the battery in a real cartridge.

---

## Limits

The NES is small. These are the current limits. Add buttons go grey when a
list is full. The two picture budgets are shown live while you draw:

- **map tile pieces** (art tab, under the tile): all map tiles share 128
  different 8x8 quarters. It also says how many of this tile's quarters no
  other tile uses. A stroke, import or tile sheet that would pass 128 is
  dropped, with a message naming the tiles with the most quarters of their
  own, so you know what to reuse.
- **enemy pieces** (enemies tab, under the size): see "Enemies tab".

| thing | limit |
|---|---|
| maps | 64 |
| map size | 16 x 15 up to 128 x 128 tiles |
| map tiles | 64 |
| unique 8x8 quarters across all map tiles | 128 |
| characters | 32 |
| classes | 8 |
| party members | always 3 |
| enemies | 64 |
| enemy picture | 48x48 (small) or 80x80 (big) |
| enemy groups | 64 |
| enemies in a group | 4 small or 2 big, up to 3 different, 128 8x8 pieces together |
| battle zones | 16 |
| items | 64 |
| items one member carries | 8 |
| gold | 65535 |
| groups one zone sends | 8 |
| HP and MP | 999 |
| top level | 30 |
| spells | 32 |
| spells one class learns | 6 |
| XP | 65535 |
| strength, agility, defense, attack | 255 |
| XP and gold one enemy gives | 9999 |
| different character looks on one map | 5 (the party doesn't count) |
| people + events per map | 32 (the ship and airship count) |
| common events | 32, running each other up to 4 deep |
| pages per event | 8 |
| switches | 128 |
| counters | 16 |
| steps per page | 32 |
| steps in one "move person" path | 16 |
| text | 26 letters per line, 3 lines per box |
| songs | 16 (about 16KB of music in all; parts used again are free) |

If you hit the 8x8 quarters limit, make tiles share more of the same art,
like using the same plain grass quarter in several tiles.

When more than 4 people stand in the same row (your party counts), they take
turns blinking. That's a real NES limit: it can only show 4 people side by
side. The game spreads the blinking out so each person is only off for a
moment, and your hero never blinks. Spread people out if it still bothers
you.

---

## How to...

**Make a door into a house**

1. Make a second map for the inside of the house.
2. On the village map, use **people + events** on the door spot. Add a
   **step-on trigger**.
3. Add **+ go to map**, pick the house map, and set x and y to a spot just
   inside its door.
4. On the house map, do the same at its exit, leading back to a spot just
   outside the door on the village map. (Don't put the hero right on top of
   the other door, or they'll bounce back and forth.)

**Make someone say something different the second time**

1. On their page 1, add **show text** with the first line, then **set
   switch** (make a new one, like "met the old man") to on.
2. Add **+ page**. Set **use this page** to *when switch is on* and pick
   "met the old man."
3. Change page 2's text to the second line. Remove the set switch step.

**Make a locked door and a key**

1. In **art → characters**, draw a "door" character (it doesn't need to
   walk, so all frames can be the same).
2. Make a person or sign who gives the key: show text "You got the key!",
   then set switch "has key" to on.
3. On the door spot, add a **+ person**:
   - Page 1 (always): looks like your door, starts when *you talk to it*,
     shows text "It's locked." Because it's visible, it blocks the way.
   - Page 2 (when "has key" is on): looks like *nothing*, starts when *you
     step on it*, and does **go to map** into the room. Now the door is gone
     and the spot works like a doorway.

**Give the party a ship after a quest**

1. In the **map** tab, pick **ship + airship**, choose **ship**, and tap a
   sea spot next to the shore on your world map.
2. Set **there** to *once a switch is on* and make a switch, like "got the
   ship."
3. Have the person who gives the ship **set switch** "got the ship" to on.
4. In **art → map tiles**, make sure your water tile has **ship can sail** on.

---

## Problems and fixes

| message | what to do |
|---|---|
| "Map tiles use too many unique 8x8 pieces" | Reuse art between tiles, or delete tiles you don't use. |
| "...has N people and events; the limit is 32" | Remove some people or events from that map. |
| "'go to map' position is off the map" | Fix the x and y in that step. x and y must be inside the map it goes to. |
| "A 'go to map' command still leads here" | Change the doors that lead to the map before deleting it. |
| "This is where the game starts" | Use the **start** tool on another map before deleting this one. |
| "The game is too big" | Remove maps or long text. |

---

## Words

- **ROM**: the game file. ez-rpg makes `.nes` ROMs.
- **Emulator**: an app that plays NES games on a phone or computer.
- **Tile**: a 16x16 square of map art.
- **Palette**: a set of 4 colors a tile or character uses.
- **Event**: anything on a map that does something: a person, sign, or
  step-on trigger.
- **Page**: one version of an event. The last page whose condition is true
  is the one that's used.
- **Switch**: a yes/no memory for things that have happened.
