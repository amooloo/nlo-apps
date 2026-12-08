# NLO Tray Maker (nlo-bleachtray)

Makes the bleaching-tray model from a scan — with the gel reservoirs, the Trimlign base and the trim line — and
puts it into OrthoFactory as an order, like a Titan export. Nothing to pay per case. Runs on the lab PC.

## Everyday use (2 minutes)

1. Export the patient's scan from the scanner, with the patient's name in the file name (the scanner does this on
   its own, e.g. `Jane_Doe_20261015_09-20-31_upper.ply`). **PLY when the scanner offers it** - it carries the colour,
   which the app uses to find the gum line; STL works too.
2. Click the teal **Create a case** button at the top of the **Tray Maker** page (any office computer; home page → Tray Maker)
   and drop the scan files into the pop-up - or drop them anywhere on the page, which opens the same pop-up (10/27/2026: the
   old New case card is gone; a case waiting under **To make** opens the pop-up pre-filled when clicked). The pop-up asks what
   to make of it - **whitening tray**, **retainer (TT)**, **mouthguard (MG, braces on)** and/or **Phase I (P1)** retainer - whether the scan has
   **braces on** that should come off first (never assumed) - and whether the opposing arch is coming: drop that
   one too, answer the same for it, then **Start**. Nothing runs before Start. A whole day's scans dropped at once
   (file names of more than one patient, or more than two files), or files dragged into
   **`S:\clinical\3D printing\BleachTray`**, run with the default (both) without questions - and with any braces left
   on. An iTero export's upper + lower (`123456789_lprofile_occlusion_u.ply` / `_l.ply`: an order number, no name)
   are one patient's: the pop-up asks as for any drop, with the arches filled in from `_u` / `_l` - type the name
   (until 10/19/2026 the two were taken for two patients and ran as a whole day's drop: no questions, braces on).
   Several people can drop at the same time: cases run one after another and the list shows who is waiting.
   **Made recently?** (10/29/2026, the doctor: "if someone is adding the same person, please add a warning that this pt
   was recently processed ... or continue anyway"): before anything is made - Start, a whole day's drop, Make tray - the
   app checks every case on file. The same patient made in the last 14 days, or a case made from these very scan files
   (the scanner's date-and-time name, at any age), brings up **Made recently — a duplicate?** with each such case (what
   was made, when, sent or not) and its **Open** button; **Go back** keeps the scans in the pop-up, **Continue anyway**
   makes it. The opposing arch that joins a case started minutes ago is not asked about, nor are discarded or failed
   cases. (`POST /api/recent`; names compared without case, accents or extra spaces; a plain `upper.stl` is anyone's
   and never counts as "the same scans".)
3. A few minutes later the case shows **"check & send"** in the app, with **four models**: whitening tray (WT) and
   thermoformed retainer (TT) for each arch. Look at the 3D result (trim line, reservoirs, position on the base) and
   nudge the base if needed. Each thing you might fix has its own tab, each with one brush (the ball on the model;
   its size is the slider; hold **Shift** and drag, then **Apply & re-run** - every fix is kept for every model made
   from that scan and every later re-run): **Clean-up** cuts away what is not the arch (tongue, cheek, a flap, the
   pad behind the last molar - gone from the scan). **The tabs are the steps, in order** (the doctor, 10/21/2026:
   "there should be a step by step protocol - if the final case looks good, good; if it needs to be done, go through
   it step by step in an order that makes sense"): Result first - looks right, send it; not right, **Fix it step by
   step** - 1 Clean-up (it changes the scan, so everything after it is found again), 2 Braces (a scan with them on:
   off before the teeth are found), 3 Segmentation (which vertices are which tooth), 4 Teeth (their numbers - on
   the segmentation as it stands), 5 Phase I (its dots, on the numbered teeth), 6 Reservoirs, 7 Block-outs and 8 Pontics
   (on the model as it will be made), then Result. The brush box says "Step k of n" with Back / Next; the steps that do not
   apply to a case are skipped in the count. Edits on every tab are kept and go with one Apply.
   **Clear** asks first (click it again within 5 s) and can be undone for 20 s (a mis-click threw away a whole
   segmentation, 10/21/2026). Its **Erase** brush takes a stroke back before Apply, and once a
   cut is applied **Bring back what was cut** puts the scan back as it was before the first cut (every model from it
   is made again); **Segmentation** repaints tooth / gum labels (the white
   stone model with each tooth in its own colour): the **Tooth** brush paints the colour of the tooth the stroke
   starts on - where one colour has run over onto the next tooth, start on the right tooth and paint over the bleed
   and it is that tooth again, a clean split (the doctor, 10/21/2026: "wherever the brush picks from will be the
   colour that is painted"); started on gum - no colour - the stroke is gum, so a stroke from the gum onto a tooth
   takes the bleed off and a stroke from the tooth onto the gum takes the tooth's colour out over it, with no switching
   between brushes (the doctor, 10/21/2026: "use the same logic - if you start on gum then your strokes will be no
   teeth"; **Gum** is still there for a stroke that must be gum whatever it starts on) - and has the **Contact** tool
   (10/27/2026, the doctor: "show the detected contacts so they can be moved / deleted / added"; "contact dots from
   the occlusal view misbehave - multiple shades in one tooth - better placed from the facial for the anteriors"):
   every split the app made between two colours shows as a **ring** lying on the surface at the facial-most point of
   the boundary (`findContacts`, from the label adjacency the page already builds), and the view no longer turns to
   look from above when the tool is picked - the anteriors are done from the front. Three things: Shift-click where two
   teeth touch and no ring is, and a **yellow dot** puts the split there (crowded lower incisors, where one colour runs
   across two teeth and the reservoir ends mid-tooth); Shift-click a ring and it gets a cross - **no split** there, the
   two colours are one tooth after Apply (a partially erupted tooth the app took for two); Shift-drag a ring (or a
   dot) and the split moves (a no-split where the ring was, a dot where it was dropped). A dot on gum is refused
   (teeth with a space between them need none; most arches need no dot at all, a crowded one two or three), Backspace
   takes the last one back, a click on a dot or a crossed ring takes it back; applied dots show pale, an applied
   no-split shows as a pale crossed ring and a click on it brings the split back on Apply. The Tooth
   brush picks the colour of the vertex under the click itself (the commonest colour within the brush picked the
   neighbour when a stroke started near a boundary - "sometimes it starts to paint the other tooth's colour"), the
   cursor shows the colour being painted, and painting a tooth's own colour (or plain tooth) back over a mistaken
   pick takes it back;
   **Phase I** (on a Phase I case only) takes the doctor's own dots: **Cutout outline** (the easiest way - since
   11/10/2026 a **curve through a few dots, one outline per side**: Shift-click dots from the distal of the 2 round the
   tongue side to the E / 5 and a smooth curve is drawn through them (amber dot = start, blue = end); nothing to finish -
   a dot belongs to the side it is clicked on; Shift-drag a dot to bend the curve, Shift-click the curve to add a dot,
   Shift-click a dot to delete it, Backspace / Undo last dot takes the last one; Shift-drag on the model draws freehand
   and becomes dots; an applied outline (pale) is dots again once its side is touched; 10/27/2026 - the
   doctor: "start by clicking on the distal of the 2, trace around the lingual aspect, then go to the E/5, and you
   connect it to the rest of the trim line") - three steps per side: Shift-click the distal of the 2, click your way
   round the tongue side of the C/D area as far onto the gum as the cutout should go, click last on the E (or the 5)
   where the cutout ends, then click that dot again or press Enter; the app cuts out everything between the outline and
   the cheek side, keeps the 2 and the teeth behind the last dot whole, and joins both ends to the trim line (the panel
   says which click comes next; Backspace takes a dot back, Esc drops the outline; the outline is kept with the scan
   and shows pale once applied; Clear on the tab takes the applied ones away too) - **Cutout span** - Shift-click the near and the
   far end of the cutout on a side and it runs between the two dots, mesio-distal, whatever stands there - and
   **Ends here** - one dot per side where the retainer stops, nothing covered behind it - and **6 is here** - Shift-click
   the first molar when the app has it wrong (a space between the front teeth counted as a tooth gone shifts the
   count) and the side is counted from it - 7 behind it, and in front of it one less per tooth, a space of 4.5 mm or
   more between two teeth counting as a tooth gone (the D across the E's space is the 4); **Teeth** shows every tooth's number on a badge at the end of a leader
   line (the doctor, 10/21/2026, after a clip of another program: "a line drawn from every tooth with a drop-down
   where you can pick primary and adult tooth"): click a badge, pick **Perm** 1-8 or **Primary** A-E, and the rest
   of that side is counted from it (one more going back, one less going forward); **× not a tooth** makes a label gum
   again, **auto** gives the app's count back; badges given by hand show orange, and the numbers are kept with the
   scan (`tooth_ids`, by label - the labels are frozen for the scan from then on so a later run cannot renumber
   them underneath; a brush fix in the same Apply carries them onto the new split by majority); **Reservoirs** shows the reservoirs in red and you **Paint** more
   (a tooth behind the 5s, a part a recession set-back took away) or **Erase** them (a recession, a crown margin) -
   always a millimetre off the gum line, feathered at the edge of your stroke, ignored on gum; **Block-outs** fills
   the undercut you mark out (under a pontic, round an implant crown, a black triangle) so the retainer seats - **Outline**
   it: Shift-click corner after corner round the area and click the first dot again to close, the inside is filled
   (or use the **Block out** brush); **Pontics** (11/6/2026, the doctor: "when we need to make retainers with missing teeth
   we can click + and add optional pontics ... height, width and thickness should be adjustable") stands a tooth shape
   where a tooth is missing, so the retainer carries a tooth-shaped pocket there for the lab to fill: the tab offers a
   **+** badge in every space (from the tooth numbers - a space of 5 mm or more counts as a tooth gone, or give the numbers
   on the Teeth tab) - click it and the missing tooth's own shape (Dr. Christian Brenes' pontic library, 28 shapes) stands
   there, as wide as the room between the neighbours less 0.6 mm, as tall as the neighbours, its base 2 mm into the gum;
   or Shift-click the gum anywhere. Then move it like a tooth in a setup (the doctor's clip of the tool he likes, 11/6/2026):
   **drag the arrows** on its axes - red along the arch, blue out / in, green up / down, 0.1 mm steps - and **drag the arcs**
   to turn it round its long axis (green), tip it (blue) or torque it (red), 1 degree steps; the handle under the mouse turns
   yellow and chips at the arrows say how far it has moved since it was placed (**Reset position** puts it back). **Width /
   Height / Thickness** sliders, **Into gum**, another **Shape** (one from the other side is mirrored), Shift-drag the pontic
   itself to carry it along the surface, **Delete**. Shown in ivory on the Result; a whitening tray or a mouthguard is made
   without them; **Braces** (only
   for a scan dropped with Braces on, or a mouthguard) takes off a bracket or bit of wire the app missed, and its
   **Not a bracket** brush marks tooth or gum the app took for a bracket (left as scanned on a retainer, left out of
   a mouthguard's band; blue on the tab, kept with the case and saved with its lesson). **Also make …** in the Check & send box adds the other
   tray type from a scan already in the case (chose the retainer, now the whitening tray is wanted too): no re-drop,
   the tooth split is reused, and Send writes the order with every model. The **mouthguard** (upper only, for now) is
   the fifth icon in the model row at the bottom right: grey while the case has none - a click asks whether to make
   one from the upper scan - and a model like the other four once it is made.
4. Click **Send to Trimlign** and tick the pieces that go (all are ticked; the box names each one - *Lower · Retainer (TT)* - with
   its state and the OrthoFactory name it had if it was sent before). **Export** is the other way out (10/27/2026 - the doctor: "there
   should be a clear EXPORT button"): the same checklist, with the print folder's address shown at the top (click it or **Copy**
   to paste it into File Explorer or PreForm), then **Write to the print folder** - the main button (10/28/2026): the print files,
   the model with its base, go to the office share filed by patient, and the button turns green *✓ Written* with a green strip
   naming the folder and the files - or **Download (zip)**, the same files as one zip through the browser, named as the print
   folder names them (`2026-10-27_Jeffers_Josiah_Lower_TT.stl`). The order's own files (the Titan-named STL / .pts, the body, the trim line, the scan with reservoirs) are under
   **Advanced files** in the Check & send box, for a check only. Only Send puts the case in OrthoFactory (the Trimlign software) → **Production**, like any Titan case:
   the whitening trays as Template pieces (`TU0A` / `TL0A`), the retainers as Aligner pieces (`AU1A` / `AL1A`), a mouthguard as a stage-2 Template piece (`TU2A`), a Phase I retainer as a stage-3 Aligner piece (`AU3A` / `AL3A`).
   **The last letter moves on** (`AL1B`, `AL1C`, …) whenever that piece has been sent for the patient before - from
   this case, another case, or Titan - the way Titan marks a new version. OrthoFactory takes a repeated name for the
   same piece and keeps cutting along the first one's path: a second lower retainer for one patient, sent as `AL1A`
   again after the first had been moved 1.4 mm on the base, was cut along the old line - shifted sideways, not
   following the teeth (10/19/2026). After Send the box names the pieces, and says so when OrthoFactory still has an
   earlier order for the patient (with how far its trim line is from the new one): trim each tray with the order
   of the model it was printed from, and delete the earlier order in OrthoFactory if its model is not used. In the
   Trimlign simulator the green dashed line (the cutter's path) must lie on the black dots (the trim line).
   Print on the Form 4B, thermoform, trim on the Trimlign. **Discard** throws it away. Send also files the case for the retraining (a brush-corrected case is a lesson). The small
   **Save as lesson without sending** link, shown only on a corrected case, does the filing alone - for a case that is not going
   to be ordered - and then asks whether to keep the case in the list or move it to Past cases.

**Which model is on screen** (bottom right of the viewer): one icon per model - whitening upper, retainer upper,
whitening lower, retainer lower, then a mouthguard or plain model when the case has one - always in that order, the
ones the case does not have greyed out; click one and every tab shows that model. **Discard** clears the screen
entirely (model, boxes, case), so the next case can be picked.

**Views** (right edge of the viewer, above the model icons): **Top, Front, Right, Left, Back, Below** turn the model
to look at it from that side, framed to fill the screen; Right and Left are the patient's sides, and Below shows the
base plate see-through. Turning the model by hand afterwards works as always.

**Cases** (sidebar) holds only what still needs a decision: processing, or done and not yet sent or discarded. Sending
or discarding moves the case to Past cases at once; Save as lesson asks whether the case stays or goes.

**Past cases** (sidebar): every case the app ever made stays on file - type a bit of the name or a date to find it,
click it and it comes back as it was: look at it, print it again (the model files), **Send to Trimlign again** for a
lost print or a second set, or paint fixes and re-run. The big model files are kept for 30 days; after that only the
recipe stays (scan, settings, brush fixes, painted areas - about 15 MB per arch) and opening the case re-makes the
models in a minute. The case list also survives a restart (the last week comes back by itself).

Nothing reaches OrthoFactory without that click. Files dragged into the folder move to `BleachTray\done` when
processed, or to `BleachTray\failed` with an `error.txt`. The small black window "NLO Tray Maker" must be open on
the PC that runs the app (it starts by itself at sign-in; if it's gone, double-click `start_app.bat` in the app
folder). That one window watches the drop folder *and* serves the app page to the whole office.

## Cases from NLO Cases (the case tracker)

Retainer, whitening-tray and mouthguard cases are entered in **NLO Cases** first. Once the two are linked, those
cases wait here under **To make** at the top of the sidebar - patient, arches, what to make, remake / scan on file,
due date. Click one and drop its scan: the name, arches and tray types are filled in, and when the models go out -
**Send** to OrthoFactory, **Send again**, **Open in PreForm** or the print files - the case in NLO Cases moves from
*To make* to **Printing** by itself, with "put the models in OrthoFactory" / "sent the models to the printer" in its
history, and leaves the queue (a case started here shows *started* in the queue until then). A scan dropped straight
in, without clicking the queue, is tied to its waiting case by the patient's name: the same name, or a near miss of
it (a first name mistyped, e.g. *Jonh* for *John*, same last name) when only one waiting case fits, the kind of model breaking a tie;
the case's log says which one it was tied to. NLO Cases is told once per way out, so Send and then PreForm do not
log it twice. Linking, once: in NLO Cases, **Team & security → Lab PC → New setup code**
(or *Set up the lab PC*; it is the lab PC's own login, the same code the NLO Lab Bridge uses), copy the code, and in
the Tray Maker **Settings → NLO Cases** paste it and click **Link**. A new code made in NLO Cases means pasting it here
again (and in the Lab Bridge). The link can read the queue and add notes to NLO Cases' inbox, nothing else; the queue
items are sealed to a key this PC makes for itself (NLO Cases never gives its office key to anyone), and the setup
code and that key are kept in `jobs\tracker.dat` under Windows' own per-user encryption. Technical notes below.

## It learns from your corrections - by itself

Every case that is sent (or saved as a lesson) is saved in the app folder under `training\<Last, First> - <date>\`:
the scan of each arch, the tooth labels as approved (marked *corrected* when someone used the brush - only those
are lessons; an untouched automatic result teaches nothing new) and a `case.json`. Titan
exports (`First Last - 0 - Maxilla.stl` / `.pts`) dropped on the app page or into the drop folder are not processed;
they are filed into the same patient folder, and one that carries a shell per tooth (Titan's own segmentation) is
turned into a lesson too.

Between 1 and 5 in the morning, when nothing is being processed and there are new corrections, the app retrains the
tooth model on everything in `training\` (the base set under `training\_base` plus every corrected case). The new
model is checked out-of-fold first: it must do better on the corrected cases than the current model and must not
drop below F1 0.95 on the base set, otherwise it is thrown away. An accepted model replaces `assets\models.joblib`
(the previous three are kept as `models_prev_*`) and is used from the next case on. The sidebar shows the model's
state; *Retrain now* under Settings → Learning runs it on the spot (10-30 minutes, the app keeps working).

Two things make the doctor's corrections count: a corrected arch weighs **three** base arches in training (where the
base set's gum line and the brush disagree, the brush wins), and the new model's **tooth threshold** - the cut on
its probability where tooth starts - is calibrated on the corrected arches and stored with the model (the shipped
model's is 0.65).

**The gum line follows the gingival crease.** The model is sure well inside a tooth and well out on the gum; in the
band between, it leans *tooth* on smooth gum (the labial and palatal gum next to the incisors, behind the last
molars) and leans *gum* on the low, smooth end of a crown (a cingulum, a canine's facial bulge) - a bare probability
cut gets one or the other wrong. The gingival sulcus runs between the two as a concave crease, so the band is
decided by a race: confident tooth and confident gum spread across it, crossing a crease costs up to ~12x the
distance, and each vertex goes to the side that reaches it first (`segment.snap_to_crease`). On a young arch
with high gum this took the labial and palatal spill off and gave the cingulums back in one go; on an adult arch
and an iTero arch it changed little.

The starting set ships with the app as `assets\base_training.npz` - per arch the per-vertex features and targets
the model learns from (numbers only: no scans, no names), so nothing has to be downloaded for retraining to work.
Full base cases under `training\_base\` (scan + labels) take precedence when present.

## Sharper gum line (released 11/15/2026)

On permanent-dentition trays and retainers the tooth detection gets a second pass (`bleachtray/gumline.py`): the gum line
is cut along the gingival sulcus, the border between two teeth settles in the crease between them, and - when the scan
is an AS Connect scan whose tooth map is at hand (in the scanner's storage on this PC,
`C:\Users\Public\Documents\Alliedstar\Connect\storage\cases`, or copied to the shared drive by another PC - see below) -
the scanner's own tooth/gum map adds tooth surface the detection missed. Mouthguards are not touched. It adds about a
second.

A scan uploaded within about two minutes of being opened in AS Connect on another PC is ahead of its own map (the other
PCs copy theirs to the shared drive every 2 minutes). Such a scan - one whose AS Connect export time, in its file name,
is less than 2½ minutes old - waits for the map, looking every 5 seconds, and carries on without it after that. The log
says "waiting up to N s", then "scanner's map arrived after N s" or "no scanner map for this scan ... looked in ...".
Older exports, scans from another scanner and mouthguards never wait; `NLO_MAP_WAIT=0` switches the wait off on a PC.
The shared folder is looked for under every drive letter and by the share's network name (from the print folder).

Phase I: when the scanner's map is at hand it becomes the tooth outline (it stays off the gum in the open spaces of a
mixed dentition); the split into teeth is unchanged. Tried on one case only, judged by eye - no answer key yet.

Checked against Titan's own tooth shells on four cases (112 teeth): teeth with less than 0.85 overlap went from 36
(detection alone) to 6 (second pass) to 2 (with the scanner's map); gum line within 0.5 mm of Titan's on 72% -> 97% of
its length. **The trim line moves with it** (typically 0.6-1.2 mm towards the teeth on the first case tried, because the
old detection ran onto the gum). Tried as a test version on the lab PC on 11/14/2026 (trim line and split into teeth
judged right on a permanent-dentition case) and made the released version on 11/15/2026 - if a trim line ever sits too
close to the teeth, re-set the trim-line offset. Switch it off on a PC with the environment variable `NLO_GUMLINE=0`.

The map is only on the PC where the case was opened in the AS Connect desktop software. When people open cases on
other PCs than the one Tray Maker runs on, run this **once on each of those PCs** (open PowerShell, paste, Enter):

    [Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (iwr 'https://raw.githubusercontent.com/amooloo/nlo-apps/main/nlo-bleachtray/as_sync_install.ps1' -UseBasicParsing).Content

It sets up a Windows task under that person's login that copies each case's scan and tooth map (4 small files, cases
from the last 30 days) every 2 minutes to `<shared drive>\clinical\3D printing\AS Connect maps\<PC name>\cases`.
Tray Maker looks there by itself (whatever letter the shared drive has on its PC; `NLO_AS_MAPS` names the folder
outright if needed). AS Connect is not touched and nothing is written on that PC. It only runs while someone is logged
in there, and a case opened seconds before it is uploaded to Tray Maker may not have arrived yet - that tray is then
made the old way. Remove it with `Unregister-ScheduledTask -TaskName 'NLO AS Connect maps' -Confirm:$false`.
(Sharing each PC's `Connect\storage\cases` folder and listing them in `NLO_AS_STORAGE`, `;` between them, also works.)

## Back teeth, and a Spheres step (12/08/2026 - test branch `tray-maker-back-teeth`)

The doctor, 12/08/2026: "use what you built in Virtual Tech to enhance the Tray Maker - staff is running into issues when
the posterior teeth are not being recognized ... segmentation is generally not 100", and: "a sphere stage would be good to
identify teeth that we want to include". Replaying the staff's own corrected cases showed where the back teeth went: the
first pass found them, and the gum-line step (11/15) then took them away.

- **Last teeth no longer leave at the gum-line step** (`gumline.refine_gumline`). Its rule for the pad behind the last
  tooth ("no longer than the tooth in front, plus a little") measured from the back of the tooth in front: with a space
  between the two (a tooth gone) the whole last tooth lay "past the pad" and went to the gum - both 7s of one lower, a
  lone molar of another. The length now runs from where the last tooth itself begins when a space of 2.5 mm or more
  lies in front of it. And a last tooth longer than the one in front lost its back half (two 13 mm lower molars behind
  9 mm teeth): where the detector is sure of what lies past the length - and it is tooth-coloured on a colour scan -
  the rule stands aside and the crease decides (that part was "surely tooth" on 82-85% of its points for those two
  molars, on 0-39% for every pad among the 27 last teeth checked).
- **Every tooth keeps a seed.** The cut keeps a tooth only where it has a sure "this is crown" seed; the seeds were the
  top of each label, and where a last lower molar's label took in the pad rising behind it, the top was the pad's - the
  crown got none and the whole molar went. A tooth left without a seed is now seeded from its surest points (well
  inside it, tooth-coloured on a colour scan); one that is gum-coloured through and through gets none and still goes.
- **A safety net** (`gumline.keep_real_teeth`): a tooth the cut took away (three quarters of it or more) gets back what
  it lost that is tooth (by the scan's colour; by the detection on a scan without colour). The log says so.
- **The split fix Virtual Tech has had since 11/18** (`segment.arch_boundaries`): a sliver at the very end of the arch
  could throw away the real contact one tooth further in, over and over, until a whole side of back teeth was one
  tooth (in the log: "merge 4.0 mm segment at s=-50.0" again and again). This one applies to Phase I cases too.
- **Spheres** - a new tool on the Segmentation tab (Virtual Tech's spheres; `seed_split.claim`): every tooth the app
  found carries a white sphere. Shift-click a tooth that has none (left plain): a green sphere, and Apply finds that
  whole tooth from it, down to the gum line - no painting. Shift-click a tooth that has one: its sphere turns red and
  Apply leaves that tooth out (a wisdom tooth half through, a tooth the tray is not to cover). Click again to take
  either back; the log says what each did ("missed-tooth dots: 1 of 1 found a tooth there", "spheres: 1 tooth left out").
- **Virtual Tech's finishing steps are in, but off** (`gumline.finish`; `teeth_polish.py`, `gum_colour.py`, `gum_cut.py`
  copied over unchanged): tooth edges cleaned, tooth left to the gum joined by colour, the gum line put in the crease.
  On the staff's cases they moved gum lines the staff had accepted (a median 0.05 mm, 90% of the line under 0.2 mm),
  and "tooth by colour" took pale gum beside two molars for tooth - so they wait for the doctor's word.
  `NLO_VT_FINISH=1` on a PC switches them on. Permanent dentition only.
- **A tooth behind a long space stays on the model** (the doctor's case of 12/08/2026: a lone lower molar behind two
  missing teeth, painted in by the staff, and the model still stopped at the space with the beam pointing at nothing -
  "the gum line came out in 2 pieces and only the longest was used"). The ridge band that carries the trim line
  across a space (`segment.edentulous_gaps`) took the top 2 mm under the ridge's highest point: on a resorbed saddle the
  middle fell out and the band came in two halves. It now follows the crest station by station. Behind it, islands of
  teeth still apart are joined along the ridge by a longer bridge (`pipeline.LONG_SPACE_MAX`, 24 mm), so a tooth that
  is labelled is never dropped from the model for standing alone.
- **`tools/test_lessons_teeth.py`** replays every corrected lesson under `training/` through today's split and counts
  the teeth not found, cut short, run together and not-a-tooth against what the staff sent. Run it after any change to
  the split. On the 14 permanent-dentition arches checked while this was made (194 teeth): real teeth taken away by the
  gum-line step 3 -> 0, cut in half 4 -> 2 (the two left are not at the back), gum lines the staff had accepted
  unchanged. One "tooth" the staff had left out is kept now: a lone molar behind a long space - a real tooth; a red
  sphere takes it out when the tray is not to cover it.

## Printing (print folder + PreForm)

Two things leave the app when a case is **sent**:

- the **OrthoFactory order** (Titan-style folder with the `.pts` trim line) goes to the Trimlign input folder, as always;
- the **printable models** (STLs, base and all) are filed in the **print folder**, one folder per patient and one file
  per model named by date, patient, arch and type:

      O:\clinical\3D printing\Models\
          Doe, Jane\
              2026-10-18_Doe_Jane_Upper_WT.stl      WT whitening tray, TT retainer template, MG mouthguard
              2026-10-18_Doe_Jane_Lower_WT.stl

  Sending the same case again replaces its files; a new case for the same patient on the same day gets `_2`, `_3`.
  The folder defaults to `Models` next to Titan's folder on the office share; Settings → *Print folder* changes it.

The models then open in **PreForm** on the PC that runs the app (the lab PC, where the Form 4B's software is) straight
from the print folder, so printing is the next click. They are written flat with the base on the platform (z = 0), so
they land horizontal with no supports; PreForm keeps its own last resin and layer height. **Open in PreForm** in the
Check & send box does the same any time, before or after sending (it files the models too). PreForm is found by itself
in its usual install folder (PreForm 3.6x keeps the program in a versioned subfolder next to `PreFormLauncher.exe`);
Settings → PreForm has the path if it lives somewhere else, and the switch to turn the open-on-send off.

**From any other PC** with PreForm installed, the button reads **Open in PreForm on this PC** (with a smaller *on the lab PC*
beside it), and a Send made from that PC opens the models there rather than on the lab's screen. Once per PC, Win+R:

    powershell -NoExit -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (iwr 'https://raw.githubusercontent.com/amooloo/nlo-apps/main/nlo-bleachtray/preform_link.ps1' -UseBasicParsing).Content"

(Settings → PreForm has a *copy the line* link.) What it does, and says, line by line (10/29/2026 - the doctor: "when I
click open, nothing happens"; the old handler was a PowerShell script behind a `wscript` launcher, and on his PC Windows
never let it run: its log had the setup in it and not one click):

1. **builds the handler** - `nlobt.exe`, from `nlobt.cs` in this folder, with the C# compiler that comes with Windows
   (.NET Framework 4, `csc.exe`): no admin, no program downloaded, no script in the click's path. When it cannot be built
   the PowerShell handler is used instead, as before.
2. **registers `nlobt:`** for that Windows user (HKCU), named *NLO Tray Maker* - the name the browser shows ("…trying to
   open NLO Tray Maker", no longer "Microsoft Windows Script Host").
3. **checks that Windows starts it from a link** - a self-test link (`nlobt://selftest?t=…`) with no browser involved -
   and says *[OK]*, or in red what stops it: the handler blocked from running (antivirus or a Windows policy: the
   line names the file for the IT person), or Windows not starting it from the link.
4. **stops the browser asking "Open NLO Tray Maker?" on every click.** The page is `http://lab:8765` - not https - and
   for such a page Edge and Chrome never offer *Always allow*: they ask every time. The setup sets the browser policy
   `AutoLaunchProtocolsFromOrigins` so that `nlobt:` links from the Tray Maker (`http://lab:8765`, host `lab`) open
   without the question - only `nlobt:`, only from there; any other protocols already in the policy (Teams, Zoom…) are
   kept. Policies live in HKLM, so Windows asks for an administrator's OK once (one `.reg` file imported by `regedit /s`;
   no script runs elevated). Cancel it and the browser just keeps asking - click **Open**. Still asks after an OK? Open
   `edge://policy` and click *Reload policies*, or restart the browser. (Any machine policy makes Edge show "Managed by
   your organization" in its menu.)

It ends with **DONE** (or **NOT WORKING YET**, pointing at the *[!!]* line). The print folder must be on the office share
for this (the default is). Re-running the line replaces the handler with the current one and changes nothing else.

How the click works (10/27/2026, the doctor: "a PowerShell prompt, and nothing happens"): a browser lets a page start a
program only in the few seconds after a click, and filing the models first - a rebase and the copies to the share - used
up that window, so the link was dropped without a word. Now the page asks for the names the files *will* have
(`GET /api/jobs/{id}/printpaths`, nothing written), sends the `nlobt:` link at once, and has the models filed right after
(`POST /prints`; on a Send, the order's own filing); the handler on that PC waits for the files to appear (up to the
link's `wait=` seconds; a file still being copied is waited for until its size holds still) and starts PreForm with
them. Every run is written to `%LOCALAPPDATA%\nlo-bleachtray\preform_open.log` (the link, the files found and missing,
the PreForm found, what was started), and anything that stops it - no PreForm here, files not reachable, drive-letter
paths that are not share paths - is said in a message box kept on top of every window, never silently.

**What the page says comes from the handler** (10/29/2026): the link carries a one-time token and the app's address
(`&t=…&cb=http://lab:8765`), and the handler reports back - `GET /api/preform/ack?t=…&s=started|opened|error&pc=…` -
which the page reads (`GET /api/preform/status/{t}`): "*DRA got it — waiting for the files*", then "**✓ Opened in
PreForm on DRA**", or "*PreForm did not open on DRA:* <the reason>". Nothing heard within 8 s: "No answer from this PC"
with the setup line - and still listening until the handler's wait is over, for a browser question answered late.
(Before, the page guessed from the window losing focus, and the browser's own question did that: it said "handed to
PreForm" while nothing had run.) The handler only ever calls back the app's own address (http/https, the host and port
only). The paths are share paths: a print folder on a mapped drive is turned into `\\server\share\…` (`_to_unc`:
WNetGetConnection, else `net use` - the first has nothing when the app was started under another account or session
than the one that mapped the drive), and the page warns when they are still drive letters.

## Scanner integration (AlliedStar or any scanner that exports STLs)

Settings → *Scanner export folder* → Save (once, for the whole office). The app lists the scans exported in
the last 14 days, grouped by patient and arch; **Make tray** copies them into a case and processes them. The
originals in the scanner folder are never touched.

## Updating the app

On the PC that runs the app: **Win + R**, paste this line, Enter (it downloads the newest version, keeps your
settings and the base, restarts the app, and ends with "UPDATE DONE"):

```
powershell -NoExit -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (iwr 'https://raw.githubusercontent.com/amooloo/nlo-apps/main/nlo-bleachtray/update.ps1' -UseBasicParsing).Content"
```

On a PC that allows .bat files, double-clicking `update.bat` in the app folder does the same.

## Moving the app to another PC

Two lines, each pasted into the Run box (**Win + R**) - no files to download or double-click. Only one PC should run
the app at a time (two watchers would create duplicate orders), so the old PC goes first. Any PC that can see the
S: drive can host it; it just has to be on and signed in.

1. **On the PC that runs the app today** - stops the app, removes its autostart, and packs the cases, lessons,
   settings and the Trimlign base into `S:\clinical\3D printing\BleachTray_move-from-<PC name>`:

   ```
   powershell -NoExit -NoProfile -ExecutionPolicy Bypass -Command "$NLO_MOVE='pack'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (iwr 'https://raw.githubusercontent.com/amooloo/nlo-apps/main/nlo-bleachtray/move.ps1' -UseBasicParsing).Content"
   ```

2. **On the new PC** - installs the app (and Python, if the PC has none; no administrator needed), takes the pack
   over, sets the app to start at sign-in, opens it, and ends with the PC's name:

   ```
   powershell -NoExit -NoProfile -ExecutionPolicy Bypass -Command "$NLO_MOVE='install'; [Net.ServicePointManager]::SecurityProtocol='Tls12'; iex (iwr 'https://raw.githubusercontent.com/amooloo/nlo-apps/main/nlo-bleachtray/move.ps1' -UseBasicParsing).Content"
   ```

   It refuses to take the pack while the old PC is still serving the app. With no pack on the S: drive it is a
   fresh setup (the base is learned from a Titan export, the drop folder created). A fresh PC without Python gets
   Python 3.13 installed for the signed-in user first.

3. The NLO apps home page sends **Bleach Tray** clicks to the PC named in `nlo-bleachtray.html` (`DEFAULT_LAB_PC`) -
   change that name to the new PC's, or, in any one browser, open the page with `?help` and use "Use a different PC".

The old PC keeps its app folder (nothing is deleted); it just no longer starts the app. On a PC that allows .bat
files, `uninstall_autostart.bat` / `install.bat` do the same by hand.

A case keeps the patient it was made for: the page's name fields are filled from each new drop's file names (empty when
the name is not in the file name - then it has to be typed), and a re-run never renames a case from them; a case
without a name takes one through the patient line only.

## If a case needs a look

The dot tools (Contact, the Phase I dots and outline) and the Block-out outline show a **crosshair** lying on the
surface instead of the brush ball (the doctor, 10/27/2026: "instead of a circle/sphere when it comes to contact points
and the block-outs, use a cross-hair") - four arms with a gap in the middle, drawn over the model, so the exact spot
stays visible; the ball stays for the brushes.

From any office computer open `http://lab:8765` — or click **Bleach Tray** on the NLO apps home page,
which opens it for you (the black window on the lab PC prints the exact address). Drop a scan anywhere on the page:
it processes on its own and writes the OrthoFactory order (the green line under the result confirms it). See the
result in 3D, paint over a tooth the computer missed (hold **Shift** and drag on the *Segmentation* tab),
re-run. The trim line is drawn as a thin tube lifted 0.16 mm off the model along the body's surface normal at each point (the pipeline keeps the normals in the state file and the report notes how far the line sits from the surface, `trimline_off_surface_mm`), so it lies on the model like a thread from every angle and never shows through it; the far side is only a faint whisper. The boxes over the viewer stay small: controls only, the explanation behind **?**, and **–** folds a box to a chip in the corner that brings it back. **Position on the base** (Result tab, folded by default - the chip opens it, and the base's handles - the thin blue ring and the draggable plate - exist only while it is open, so the plain view is just the model): the arch stays where it is and the *base plate* moves under it - drag the plate to slide it, drag the ring to turn it (or use the step buttons); the first touch flips the view to the underside with the plate see-through, so the locating holes are checked against the arch footprint (*Underneath (holes)* / *From above* switch the view), and the box says live whether the two **locating holes stay clear** of the model's foot - green with the clearance, red with how far to slide when a hole is under the model (`holeClearance`: the foot outline from the report, moved as the preview moves it, against the holes at ±7.47, -19.0 with a 2.0 mm rim and 0.5 mm needed - the same test the server makes). *Apply* re-makes the order, *Reset to automatic* goes back. The placement is kept **per arch** (`params.adjust_by_arch`): moving the lower touches the lower's two models only, the upper stays where it is, and a move that is not applied yet survives a look at the other models of the case. A turn / shift at the same height does not re-run the pipeline: the finished body (tooth mark included - it is put on the body before the base now) is moved as one rigid piece and only the base plate, the engraving and the files are made again (`replace_placement`, ~3 s a model instead of ~45); a height change (*Down / up*) rebuilds that arch's models. A brush fix likewise re-makes only the models made from the scan it was painted on. The page fetches the case's files (body, block-outs, trim line, brush mesh) with the browser cache bypassed and the server sends them `Cache-Control: no-store`: they are rewritten at the same URL on every re-run, and Chrome's heuristic freshness (a `Last-Modified` minutes old, no cache header) used to serve the previous body for a while after a move - the moved arch's trim line over the unmoved body, "the base shifted back and the trim line moved". (The numbers sent to the server are the arch's move relative to the base, as before.) **Label** (Result tab, its own chip under *Position on the base*; called Text until 10/27/2026): the label on the model shows the moment the box opens - a yellow card where it is now, and the letters themselves in yellow once made, so they are found at a glance; *Start → end on the model* then two clicks on the model lay the text between them (Titan's way: the middle of the text at the middle of the span, reading from the first click to the second, letters sized to the span), or drag the card; what it says (initials as J.D, last name, full name - no W / R since 10/22/2026: the material says which tray it is, and the base carries it), *Raised* / *Cut in*, turn and size buttons, *Auto* for the molar again, *Apply* (seconds - the model itself is kept). *Make*: *Whitening tray + retainer* (default, both per arch), *Whitening tray 5-5 only* (reservoirs 5-5, line 1 mm onto the gum), *Whitening 3-3 only*, *Retainer only*
(line 1.25 mm onto the gums, semi-scallop), *Plain model*. The whitening tray's line sits 1 mm onto the gum by default (Settings → *Whitening tray line*, 19 Oct 2026): the Trimlign's bur is ~1 mm wide and runs centred on the line, so a line right at the gum line cut into the tray over the teeth; the extra millimetre leaves room for the bur and for finishing with scissors. A browser that had the old default (at the gum line) saved is moved to 1 mm once; the other choices stay as chosen.

---

## Technical notes

**What it writes.** A Titan-style OrthoFactory order folder in Factory #1's input folder:

```
<Titan folder>\2026-10-15 10 59 21 - A - Dr. Amir Akhavan - Jane Doe - 4ee1\
    125189205_1_Order.xml                  <OrderData Type="Titan_Angled"> … <Aligner Name="TU0A"> …
    Jane Doe - 0 - Maxilla.stl         solid horseshoe + Trimlign base (locating hole at the origin)
    Jane Doe - 0 - Maxilla.pts         trim line, same frame, CRLF
```

The order ID is 100000000 + the seconds since 1 Jan 2026 (9 digits, unique per send, a 32-bit integer like
Titan's; it was yymmddHHMM, 26xxxxxxxx, more than one holds). Piece letters as above (`bleachtray/orderfolder.py`:
`sent_revisions` reads every order folder of the patient, Titan's too; the case also remembers what it sent, since
Send again replaces its own folder while OrthoFactory keeps the piece).

**How it works.** Auto-orientation from geometry (occlusal up, anterior +y, midline from mirror-image tooth
pairs, cross-checked against a parabola fit of the gum-line loop; the shape midline is used when they disagree by > 8°). A gradient-boosted classifier trained on Titan's own tooth segmentation labels every vertex tooth/gingiva
from multi-scale curvature, height-below-cusp and radial-position features; teeth are separated along the arch from four cues (an interproximal classifier, incisal/occlusal
height dips, pinches of the crown outline seen from above, facial grooves) checked against expected tooth widths,
then flooded downhill from each tooth's centre; numbered from the midline. The band the trim line follows is made
**one piece** before the line is traced: where neighbouring teeth do not touch (an open contact, spacing, a small
gap the ridge step did not call a missing tooth) the tooth mask is islands and the gum line would be one loop per
island - the longest of which is half an arch, and the model built from it half a model standing off its place on
the base. Close islands are joined by a bridge along the shortest surface path between them (the gum between the
two teeth, 0.8 mm wide; `connect_line_pieces`, "gum line carried across N gaps"); if the line still breaks, the
edge zone is thinned and the band widened step by step, and a model that is still partial, or not watertight,
carries a red warning on the result line (`rep["warnings"]`). A **contact dot** from the doctor is
a boundary of its own: the automatic boundaries within 3.2 mm of a dot go, and so does everything between two dots
that stand less than 1.5 tooth widths apart (the two sides of one tooth) - dots further apart leave the automatic
boundaries between them alone (10/27/2026: before, every automatic boundary inside the dotted stretch went, so a dot
at the midline and one dragged to the 6 wiped out the four contacts between). Round each dot (2.5 mm in plan) the
tooth vertices are given to one side or the other of the vertical plane through the dot across the arch before the
flood, so the split passes through the dot rather than where the height happens to dip. That plane is normal to the
**arch curve's tangent** at the dot's position (`ArchCurve`, the even quartic the arch coordinate is measured along) -
the plane taken from the local surface normal before 10/27/2026 tipped with every bump of enamel, and a dot put on
the incisal edge from above could split a tooth into pieces ("multiple shades in one tooth"). A dot's place along
the arch is read where that plane meets the facial surface (the arch coordinate is only dependable outside the arch
curve), so a dot on the incisal edge or the lingual side lands on the same boundary as one on the facial side. A
**no-split dot** (a click on one of the rings) names the split it sits on - the two labels round it after a first
labelling pass - and that boundary is dropped and the labels made again without it (a contact dot's own boundary
never goes this way: take the dot away instead). After the flood every tooth is made **one piece**
(`one_piece_per_tooth`): each label keeps its biggest connected patch, a loose patch that touches another tooth is
cleared and flooded again from its neighbours (a loose patch touching no other tooth is an island of the mask - a
tooth the gum line crosses - and keeps its colour). Dots are kept per scan file with the other strokes
(`paint[path]["contact"]` shown as bit 32 in the brush mesh, `paint[path]["nosplit"]` served with the scan's dots)
and go into every later re-split; the corrected labels train the interproximal classifier like any other lesson. The gum line
is the 0.5 iso-contour of the tooth mask; papillae are bridged with a 2D closing and snapped onto the surface.
Reservoirs are a feathered normal displacement on the facial surfaces, kept 0.5 mm from the gum line and 0.4 mm from the incisal edges, the neighbouring teeth and the facial-lingual transition (full height ~0.6 mm further in). The solid: clipped surface closed below the floor, unioned with a
steep skirt below the scan's edge, cut by vertical walls that stand under the scan's own edge (`hug_region`, see
*Floor and skirt*; never closer than 0.5 mm to the trim line, never past the horseshoe outline) with manifold3d booleans, unioned with a manifold rebuild of the Trimlign base at Titan's
placement (facial gum line of the centrals 6.0 / 4.5 mm in front of the locating hole for upper / lower; floor
3 mm below the lowest trim-line point). The model is one solid: anything the floor or the outline cuts loose from the
arch (cheek or lip tissue, scan islands) is dropped instead of printing as a slab lying next to the model.

**The model's foot over the locating holes** (10/27/2026, the doctor: "warn, or move the base, when the locating holes
are covered by the arch"). A narrow arch - a child's Phase I lower, a crowded one - reaches over the holes at Titan's
placement (Josiah's lower: the inner wall 1.5 mm past the rim on both sides), and the printed model blocks the pins. The
automatic placement now checks the foot outline (`horseshoe_outline` of the trim line, as the body will stand) against
the holes (`hole_clearance`: distance from each hole's centre to the outline, negative inside, less the 2.0 mm rim) and
moves the arch until both are 0.5 mm clear (`slide_for_holes`): forward first, up to 6 mm - the holes sit behind the
front teeth where the horseshoe is narrowest, forward puts a wider part over them - with a sideways nudge of up to
1.5 mm allowed, for an arch that is not symmetric about the base's midline (one hole 3 mm clear, the other under the
wall: Josiah's retainer needed 1 mm forward and 1.25 mm left instead of 6 mm forward that was still short). The move is
part of the automatic placement (`rep["hole_slide_mm"]`, `rep["hole_nudge_mm"]`; the manual placement composes on top
as before) and is logged. Every finished model, the manually placed one included, is checked again in `_finish_model`
(`rep["hole_clear_mm"]`); a foot over or within 0.5 mm of a hole is a red warning on the result line, under the piece in
the Send / Export list, and on the lab's log - "slide the arch forward on the Result tab". The page's Position box shows
the same test live while the plate is dragged (`rep["foot_outline"]`, the foot at the automatic placement).

**Unapplied work** (10/27/2026). One function, `pendingWork()`, knows what would be lost - brush edits, dots and
outlines on any of the case's files that were not applied, a base moved on screen but not applied, a label changed but
not applied - and everything that would lose it asks first: Send and Export open with a yellow strip in their dialog
("Not applied yet: …, the pieces sent are the models as they were last made - without these", with *Apply & re-run
first* and the main button reading "… anyway"; the hard block that used to refuse Send and Export is gone, the
*Save as lesson* link still insists, a lesson without the strokes would teach the wrong thing), opening another case or
starting a new one asks (OK drops them, Cancel stays), *Discard* always asks (and names what goes with it), *Bring back
what was cut* asks, and closing or reloading the page brings up the browser's leave-page question. Clear already asked
(click twice) and can be undone for 20 s.

**The Trimlign base and its locating holes** (`bleachtray/basebuild.py`, 19 Oct 2026). The base is taken once from a
Titan export (`tools/import_base.py`, at install) and rebuilt as a manifold by stacking horizontal cross-sections
0.05 mm apart, because Titan's own base mesh is not watertight. Its two locating holes (at ±7.47, -19.0) are clear from
the bottom to 3.5 mm, like Titan's (3.51). The first printed model came out with them "shallow by a lot": the lab PC's
base had been rebuilt from one of Titan's lighter exports (a ~17,000-face base instead of ~110,000), where the plane at
1.875 mm misses a single contour, the even-odd nesting of everything inside it flips, and that one slab came out solid
across both holes - a 0.05 mm skin at 1.85 mm that the printer prints, so the pins stopped at 1.85. (Which Titan export
the PC happened to import decided whether its base had the skin; the light exports all did.) The rebuild is robust now:
every slab is the majority of three sections a hair apart, a slab unlike both neighbours where they agree with each other
is replaced by the majority of the three, and the result is checked against Titan's mesh with vertical rays on a 0.5 mm
grid - no thin solid layer where Titan's base is open (a skin), the locating holes clear to 3.5 mm, watertight - and is
only saved when it passes. **When the app starts** it checks its base once (`ensure_base`, cached by checksum in
`assets/trimlign_base_manifold.ok`; models wait meanwhile) and rebuilds a base whose holes are blocked. A model finished
with an older base is finished again with the corrected one when it is **sent** (Send and Send again: `_rebase` compares
the report's `base_sig` with the current base; only the base plate, its engraving and the files are made again, a few
seconds a model), so nothing that was made before the correction reaches the printer with the skin. If a base could
not be rebuilt to pass its check, every model made with it says so in red. `tools/sweep.py` checks the holes in every
model it makes.

**Levelled like Titan.** Before basing, the model is pitched/rolled so the plane through the *facial* gum line is
horizontal (plus Titan's small forward lean: 0.75° upper, 2.75° lower - measured on 8 raw/Titan pairs, which put our
frame within ~1° of Titan's). With the gum line level the floor sits a few mm under the line all the way round, so
the walls are low and even instead of 3 mm at the back and 10 mm at the front, and the tissue behind the molars drops
under the floor on its own. The rim beyond the trim line is 3 mm (Titan's bodies hug the teeth), the model ends 3 mm
behind the last tooth on each side, and all of it is a setting (Settings → Model base).

**Behind the last molar.** A "tooth" found behind the terminal molar that is far too narrow for a molar and rises
above it is the retromolar pad (or ascending tissue) and is relabelled gum, so the trim line wraps the molar instead
of running up the pad. The model is then lowered behind the last tooth on each side to 2 mm below the trim line
(`distal_relief`), so the Trimlign bur reaches the distal surface instead of hitting a wall of gum, and ends 3 mm
behind the tooth (`distal_keep`).

**Smooth distal ends.** What a patient feels at the back of a tray is a sharp turn where the line wraps the last
tooth: the gum line following a tooth label down the distal root or out onto the tuberosity / retromolar pad (a
flap of tray behind the molar), or hard corners at the disto-buccal and disto-lingual line angles. So the line is
finished round each terminal tooth (`round_distal`, `distal_round` = corner radius, 3 mm): it never goes past the
crown - the crown's distal end is where the tooth footprint has narrowed to 60 % of its width, or where the label's
lowest points climb 2.5 mm above the gum level (no cervical wall any more = pad), and never more than ~13 mm (or the
molar in front + 1 mm) from the mesial contact; the corners in the last few mm are rounded with a 3 mm radius (a
morphological opening restricted to that window, so the line only moves inwards onto the tooth, never out onto the
gum); the height along the end is smoothed and never dips more than 1 mm below the straight between the buccal and
lingual sides; and a terminal tooth whose footprint is still wide where the scan edge cuts through it is treated as
not captured whole - the tray is cut 2 mm short of the edge, over the tooth, with the same rounded corners. Moved
points go back onto the surface. The distal relief and the model's end plane use the same crown end, so a label that
leaked onto the pad no longer carries the pad along. On the 23 stored arches the line was pulled 0.3-1.5 mm onto the
tooth where it was already fine and 2-7 mm where it had run onto the pad.

**Braces on (a scan at the eval appointment).** Tick **Braces on - take them off first** on the scan when you
drop it. Only then does a coloured scan with brackets on go through `appliance.py` before anything else sees it
(the app does this itself in `_take_off_braces`, once per scan; `process()` does it for a scan that comes in by
another route when `remove_appliances` is set). It is never assumed: on plain scans the detector has taken
stained or shadowed enamel for a bracket and rebuilt real tooth surface, so a scan dropped without the box is
left exactly as scanned (and a case cleaned by an earlier version that assumed braces goes back to the scan as
scanned on its next re-run). *Finding
them* - candidates come from colour: metal is grey on iTero and a cyan-blue sheen on AlliedStar, dark
grey-brown in shadow, ties green / purple / blue, while enamel and gum sit in a narrow pink-ivory-yellow
band. Whether a candidate really is an appliance is decided by its height above the surface continued
across the candidate region; that continuation is only honest when the region is tight (a wide one on a
convex crown reads the crown's own bulge as a bump), so the height is measured, the region shrunk to what
stood proud, and measured again, four times. Incisal edges and cusps on the teeth, the vestibule and the
ragged scan edge are never candidates - unless the candidate plainly carries the appliance colour: a tube on a
second molar stands out past the arch's ring, and its hook a mm or two from where the scan's rim runs, and
ruled out there their regions were cut in half and the bump read as nothing (an upper, 10/21/2026: one tube
missed whole, the other's hook left standing); such a candidate is kept out only right at the rim, and a small
plainly coloured bit touching a kept piece in the band along the rim - a hook, a wire end - is part of it (not
on the incisal / occlusal band, whose translucent enamel reads as appliance colour, and only along the rim:
elsewhere the enamel in the archwire's shadow reads grey too). Round the small holes a scanner leaves, and the
pinholes a first pass leaves beside its patches, the whole band stays out as before - the enamel beside a fresh
patch read as "proud" to the second look and came off on a plain arch. Pieces are kept only if
they stand proud (≥ 0.45 mm) - and a piece on a back tooth whose appliance-coloured patch is the whole tooth,
tongue side (over 50 mm2) and occlusal (over 40 mm2) included, is a **metal crown's own cusp** and is left alone
(a stainless-steel crown on a lower first molar, the plain arch of a braces case, 10/21/2026: its cusps stood
"proud" of the grey crown continued across them and were cut out and rebuilt as a guess; a tube on a molar
whose occlusal is in shadow, an iTero upper, colours 100-240 mm2 but no more than 35 of it on the tongue side).
The archwire
is then traced as a smooth path through the bracket centres round the arch, so the thin stretches between
brackets that colour alone misses come too. *Taking them off* (`remove_appliances`) - the bracket's base
pad and adhesive flash are a low ledge the bump test does not see once the region is tight: a quadric is
fitted to the enamel ≥ 1 mm away (`mls_height`) and whatever in the band round the appliance still stands
> 0.1 mm above it, contiguous to the appliance, is taken too. Every face touching that region (plus two
rings) is cut out - a wire floating across an embrasure is then simply gone - and each hole this leaves in
enamel or gum is closed with a patch: a quadric fitted to the rim and the clean surface two rings round it -
to their positions and to their normals, the surface's slope there, since a ring a few rows wide barely fixes the
curvature by position alone - plus a harmonic interpolation of the rim's residuals (so the patch passes exactly
through the rim), triangulated at the mesh's own spacing, and then faired into its surroundings (a bi-Laplacian
solve: the slope carried across the rim from two rings out), so the patch bends like the crown round it. Before
the normals and the fairing the patch came out flatter than the tooth and the middle of a lower incisor sank up
to a millimetre - "carved out" (the doctor, 10/22/2026). Measured by cutting bracket-sized discs out of three plain
arches and comparing the rebuild with the enamel it replaced: rms 0.13-0.24 mm now (0.25-0.34 before), the tail
below the real surface halved. The cut never crosses the incisal / occlusal band (a bracket's ledge and the two
rings round it climbed over a small lateral's incisal edge and onto the lip tissue the scanner had fused to it; the
rim folded, the patch left a 6 mm crack, and the model filled it with a faceted chunk - "UL2 destroyed"), and
any small hole the take-off itself leaves open is closed by ear-clipping before the model is built. A long rim
(a band of wire + brackets over several teeth) is split at its waists - the embrasures - into one hole per tooth
first. The holes are every boundary loop of the cut mesh with a new edge in it: one whose old edges are short is
a hole in the surface, or a cut-out that ran into a small hole the scanner left (the cavity under a molar tube's
hook - its rim is the hole's other side, and a patch closed across the new edges alone left the cavity gaping),
patched whole; one with a long run of old edges is the scan's own rim notched by the cut, and each notch is
closed by the short stretch of old rim between its ends, or straight across where the scan ended when the
ends are within 8 mm (the hook on a second molar's tube, painted off, came back as a spur "smoothed over in
place", 10/21/2026); a rim no patch can hold is restored and smoothed over in place instead; pinholes get a triangle; the
seams are relaxed with a few shrink-free Taubin steps. A *second pass* on the result catches the low lips of
pad or ligature that sat under the first pass's threshold. The cleaned scan is written as
`<scan>_clean.ply` next to the case and becomes the case's scan file (brush, re-runs, history and the
Titan export all work on it); its rebuilt vertices are recorded as paint bit 4 (grey on the Braces tab) and
the result line says how much came off. Scans with braces are kept out of the training set.
`remove_appliances` = False (default) / True. The *second look* keeps off everything the first pass touched
(its patches, their rims, what it restored and smoothed) and a millimetre round it: the enamel beside a fresh patch
reads as "proud" of it and came off on a plain arch (97 mm2 of a Phase I upper's incisors); a tie or wire bit
further off is still caught. **Scan as scanned** (Braces tab, 10/22/2026 - the doctor:
"the original model should be available and braces removal should be an overlay ... if I see something incorrect
I don't have a chance to go back and correct it"): a tick shows the scan exactly as it came with what the take-off
takes marked orange on it (what was found - kept with the case as `bracesmask_<scan>.npy`, found once on demand for
a case cleaned before - plus what was painted Take off; blue = painted Not a bracket; `/api/jobs/{id}/rawmesh`).
The two brushes draw on it - Take off adds to the outline, Not a bracket takes away from it - and Apply takes the
braces off again from that scan as marked (the strokes travel as `raw` in the edit, vertex numbers of the scan
file, kept by position like the others). The overlay belongs to the Braces step and goes off when another step is
opened; the scan as scanned is always kept with the case. **Take off brush** (Braces tab): a bit of bracket,
wire or tie the app missed - or anything on a scan dropped without the box - is painted and goes through the
same cut-and-patch on the next run (no detection, what was painted is the appliance); the scan advances to `_clean2.ply`, `_clean3.ply`…, with the earlier
rebuilt areas, the painted no-reservoir / block-out strokes and a cut in the same run carried over by
position; saved brush fixes of tooth labels are dropped for that scan (the teeth are found again on the
rebuilt enamel). **Not a bracket brush** (Braces tab, 19 Oct 2026; the doctor: "there should be a paint brush that I
can use to paint non-bracket areas just like how there is a paint brush to paint brackets"): tooth or gum the
detector took for appliance is painted - on the smooth rebuilt enamel, where the app took it off - and on Apply
the take-off is done again from the scan as scanned (`_redo_take_off`) with the painted areas left out of it: the
strokes are kept by position in the scanner's own coordinates, with the painted surface's normals
(`job["braces_edits"][scan as scanned] = {not, not_n, add}`, in case.json), and `appliance.near_points` matches the
scan's vertices within 0.6 mm of a stroke point's normal line and up to 4.5 mm off the painted surface (what was
taken off stood over the smooth enamel the stroke is on - a lump of gum, a bump of enamel, a bracket's 3.5-4 mm tie
wings), never a surface facing the other way (the far side of a thin incisor); a piece the detector found that is
40 % or more under the strokes is left whole (`whole_pieces`: a 2.5 mm brush never covers a lump exactly, and half a
piece taken off leaves a step). Checked on the crowded iTero upper, painting over a bracket's rebuilt enamel: a
match by position alone kept 5-370 of a bracket's 1000-2200 vertices (the stroke lies a bracket's height under it),
so a pad was left with its wings shaved off and patched flat; with the normal lines and whole pieces every bracket
painted over came back exactly as scanned (1797 of 1797 vertices round it). Take off strokes are kept by position
too (`add`), so a later take-off from the scan as scanned still takes them off; a Clean-up cut made after the take-off
is made again on the new file. On a mouthguard the strokes leave the band (`paint.noshield`, paint bit 128), and
Not a bracket painted on the retainer of the same scan leaves it too. The strokes of a sent case go to
`training/<patient>/braces_<arch>.ply` + `braces_<arch>.json` (the scan as scanned, the strokes) - the lesson for the
bracket detector; the tooth labels of a braces scan stay out of the training set as before. Wire and ties left on at the eval scan make this harder (the wire floats across the
embrasures and hides the gingival enamel) - for a retainer scan, take the wire and ties off first and
leave the brackets; a mouthguard scan keeps everything (and the mouthguard model keeps the brackets, see below). Checked on 10 arches with braces (3 AlliedStar patients, 2
iTero; metal brackets, green/purple ties, molar tubes, a palatal expander) and 2 plain iTero arches: the
brackets, wire and ties are gone on all ten and the enamel reads as enamel; nothing is touched on the
plain scans. The incisal / occlusal band (never a candidate - translucent incisal edges and dark fissures
look like metal) is measured against the highest point within 4.5 mm, not 2.5 mm: a bracket or tube standing out
past the tooth's own outline is the highest thing in a small column round it, so its upper half read as "top of
the tooth" and stayed on - an iTero lower with lingually tipped premolars and molars (10/19/2026) kept most of its
premolar brackets and both molar tubes. With the wider band they come off; over 26 coloured arches the found
area grows 10-50 % on the braces scans, all of it bracket, tube and wire, and nothing new appears on the 9 plain
ones. Known limits: clear / ceramic brackets (tooth-coloured) are not found; molar bands and an
expander's arms are not bumps and stay (a band's outline can stay as a faint ridge once its tube is off); a **stainless-steel crown** is grey and stands proud like a bracket and
IS taken for one (seen on a lower, 10/17/2026 - the lingual wall of the crown was cut out and rebuilt), so
a metal crown on a back tooth is left alone by the detector (above); should one still be taken, leave the box off and paint the brackets with the **Take off** brush instead;
the enamel under a bracket is a smooth reconstruction, not the scanned surface. That holds for a lone bracket on
a tooth in line (a patch of 15-30 mm²); on crowded teeth at initial bonding the brackets, wire and ties run
together into one area over most of a tooth's cheek side, or across two teeth, and what is rebuilt there is a
guess - flat or carved (a crowded iTero case, 10/19/2026: the upper incisors fine, laterals / canines and a lower
canine-premolar pair carved). Every rebuilt area over 40 mm² is red on the Braces tab and named in a red warning
on the case (`appliance.rebuilt_areas`). Braces on is meant for scans near debond, teeth in line; a retainer
from an initial-bonding scan would not fit after treatment anyway - the mouthguard is the piece for those.
A **mouthguard made from the same scan** as a retainer or whitening tray with Braces on keeps the brackets: only
the other models get the cleaned scan (until 10/19/2026 the guard got it too and was made with no room for the
brackets; a case from before goes back to the scan as scanned when it is run again).

**Mouthguard (braces on).** Tick **Mouthguard (MG)** on the scan (or choose the *Mouthguard (braces on)* preset),
scanned with the brackets, wire and ties on and the cheeks and lip pulled back so the scan goes as far into the
vestibule as it can - that is how deep the guard will go. The model keeps the brackets: the teeth are found on a
cleaned copy (brackets confuse the tooth split), but the body is built from the scan as it is, with every bracket,
tube and stretch of wire under one continuous **block-out band** (`mouthguard.appliance_band`, 10/19/2026 - before,
a cap over each bracket left bare tooth between them; the doctor: the block-out must be continuous): a spine runs
through the bracket and tube centres round the arch, as the wire does, and along it overlapping 6 mm windows every
2 mm each take the convex hull of the appliance in the window pushed out `mg_clearance` = 1 mm, the spine pushed out
as far, and the surface within 2 mm of the spine plus a 1 mm skirt round the appliance; the union is one band from
the last tube on one side to the last on the other, bracket height, bridging every embrasure at the wire's height
(the crowded iTero upper: 95 mm through 13 brackets / tubes). **One even thickness** (`uniform`, 19 Oct 2026; the
doctor: it looked like "giant bubbles that are connected together" - thick over the brackets, thin over the wire):
each piece's reach from its spine point is measured - how far out along the push, how far up and down (95th / 5th
percentiles of its cheek-side points) - and the median piece's reach plus the clearance becomes one cross-section,
swept along the whole spine (its outer face top, middle and bottom at every spine point in each window), with the
cheek-side tooth / gum surface across its height (facing out, within 3 mm inside the spine, never the far side of a
tooth) so it sits on the teeth; a bracket bigger than the median still gets its own room. The median, not a higher
percentile: on a scan with molar bands (5 pieces, 2 of them bands wrapping the crown) the 75th percentile made the
band 6.5 mm tall, over most of the incisors' faces; the median gives 4.4-4.7 mm, bracket height. The crowded iTero
upper: 1.9 mm out, 4.4 mm tall, 2.1 mL (1.05 before); the appliance keeps its room (99.6 %). The windows' flat faces read as blocks (the doctor:
"very blocky"), so the band is **rounded off** (`mouthguard.smooth_solids`): the windows are filled into a 0.2 mm
voxel grid (column by column - a convex window is one z-interval per column), padded 0.8 mm round the appliance
(blurring thins whatever is thin - a stretch over a tube and wire lost a quarter of its appliance before the
padding), blurred with a Gaussian of `mg_band_smooth` = 1.25 mm and taken by marching cubes at the level that keeps
99 % of the appliance inside with at least 0.7 of its clearance - every edge and corner between the windows is
then round over about 2.5 mm; where 99 % cannot be kept the rounding backs off to 1.0, then 0.75 mm (one patient's
palatal caps: 1.0). The band is joined to the model after the outline cut: before, the outline's walls cut flat
faces into it where it stood out past the crowns. Adds 2-3 s and ~70 MB to a case. Appliance more than 6 mm off the spine (an
expander's arms, a lingual wire) keeps caps of its own (`appliance_shields`, as before); fewer than 3 pieces round
the arch: caps only. So the sheet forms over a smooth channel instead of locking into the bracket undercuts. The trim
line (`mouthguard.vestibular_trimline`) is one closed loop: on the facial side it follows the surface down into the
vestibule to 1.5 mm above the scan's own edge (`mg_inset`; never less than 3 or more than 14 mm below the gum line,
measured from the running mean of the scalloped gum line, and never the inside of the lip); it rises in a rounded
notch 6 mm wide to 2.5 mm below the gum line at the frena - the labial one at the midline always (found as the
shallowest stretch of sulcus near the midline, assumed there if the scan does not show it), one buccal notch per
side when a clear one shows in the canine / premolar region; lingually it runs 6 mm onto the palate (`mg_palate`);
behind the last tooth on each side it hugs the tooth 2.5 mm back (`mg_distal`), the facial deepening fading out
over the last 4 mm. **Super smooth** (`mg_smooth`, 6 mm; 19 Oct 2026, the doctor: the line was "very jaggety, it needs
to be super smooth"): the depth below the gum line is a Gaussian over 6 mm of arch before the notches go in (never
deeper than the scan allows), and the finished line is smoothed once more on the surface (`_smooth_on_surface`):
palatal points by their position seen from above (the line no longer zig-zags over the rugae and the gum's
scallops) and dropped straight down onto the palate, vestibular points by their height (over 2 mm - the notches
stay) and moved along the arch's radius onto the vestibular wall; behind the last teeth the two blend into the
line as it was. A ray that finds the far side of the arch is ignored (the hit must lie within 3 mm of the old
point along the ray), a point with no hit goes to the surface point nearest its smoothed position, and a line with
a step over 1.5 mm is kept as it was (the log says so). **Smooth from every side** (20 Oct 2026, the doctor: "the
lines are not smooth from all angles"): seen from above the palatal stretch was smooth, but dropped onto the palate
it still rode up and down every ruga and jogged where the flange narrows - from behind it wobbled. So the palatal
stretch is then pulled smooth in 3D like a string drawn taut over the surface (`_taut_palatal`, 8 rounds): smoothed
(2G - G(G) of a Gaussian over half of `mg_smooth`, which takes out the wobbles but keeps the arch's own curve - a plain
Gaussian drew it in onto the palate), then put back against the surface: a point that went into the model comes out
onto it (the line rides over the rugae instead of dipping between them), none floats more than 0.5 mm above it, and
that correction is itself smoothed along the line (a noisy scan's facets would make it jitter). The vestibular
stretch, the frenum notches and points on a tooth's faces (behind the last molars, no room) keep their place, their
neighbours move less (no step where free meets pinned), and a point never moves onto a tooth, into the scan's edge
zone from outside it, or nearer the gum line than 2 mm. On the 6 test mouthguards: the palatal stretch's
point-to-point height jitter fell 1.4-10x on the five without a palatal appliance (95th percentile of the second
difference 0.08-0.24 mm before, 0.02-0.10 mm after); points moved 0.2-0.4 mm (median; at most 1.5 mm); the distance
onto the palate stayed the same (median within 0.2 mm); on the palate the line bridges the valleys between rugae by
up to 0.5 mm. With a palatal expander the stretch runs over the appliance and stays as it was. All six models
watertight, one piece. (One of them first came out with four zero-area sliver faces on one 0.001 mm edge at the back
wall - "not watertight" when read back; `pipeline._weld_slivers` now welds such an edge and keeps the result only if
the model is then watertight.) No reservoirs, no automatic block-out (the whole sulcus under flared crowns would count as
one undercut - the real vestibule is what the guard needs), the model still sits on the base by its gum line and
the body covers the crowns the way a tray body does. The Braces tab shows what is under the shield in orange;
**Take off** on a mouthguard adds the painted part to the shield instead of removing it (a tube the app missed),
and tooth / gum fixes work on the scan as it is. In OrthoFactory the guard is a Template piece, stage 2 (`MG`);
the base says MOUTHGUARD and the tooth mark is `G`. Settings: `mouthguard`, `mg_inset`, `mg_min_depth`,
`mg_max_depth`, `mg_palate`, `mg_distal`, `mg_notch_top`, `mg_notch_width`, `mg_smooth`, `mg_clearance`, `mg_band_smooth`. Known limits: the
band is a little fuller over the brackets than between them (a soft bead at each bracket); a 2x4 in the mixed dentition (molar bands + four
incisor brackets, erupting teeth under the gum) is still hard for the tooth split - the edentulous ridge comes out as
"tooth" (harmless for a guard) but the anterior palate may too, which pushes the palatal line back: paint it **Gum**
and re-run; a scan that stops at the gum line gives a line 3 mm below it and nothing deeper.

**Phase I retainer (mixed dentition, 20 Oct 2026; `bleachtray/phase1.py`).** AISA SOP-LAB-008 / 008A / 009. Tick
**Phase I (P1)** on the scan in the New case pop-up (or choose a *Phase I retainer* preset); the row then asks **how**
(and, for block-out, **which teeth**). A Phase I case is a case of its own: ticking it unticks the whitening tray, the
retainer and the mouthguard on that scan, ticking any of those unticks it (the doctor, 10/21/2026: "when you choose
Phase I, it should unselect retainer and whitening"), and Add-model on a Phase I case offers only the Phase I retainer
for the other arch. The retainer covers the four incisors and the E/6 segments; the Cs and Ds come out. The app ticks
**C and D on each side** (positions 3 and 4 from the midline); the chips add a **5** that is partly in or untick a C
already lost. A ticked position with no tooth in it (the C gone, the canine on its way) is cut out as the space it
left. **Nothing over the 12-year molars** (the doctor: "we're waiting for teeth to erupt in, I don't want anything
blocking them"): on a Phase I the retainer ends at the 6's distal wall; a 7 and its gum are left out of the line by
both methods, and the model is scooped there like a cutout so the bur runs along the foot of the 6's wall. It is an
Aligner piece of its own, stage 3 (`AU3A` / `AL3A`); the base says PHASE I and the tooth mark is `P`.
- **The line hugs the gingival margins** everywhere - 1.25 mm onto the gum, as the first trim (the doctor: "it just
  needs to hug the teeth ... dropping it down into the palate makes the retainer weaker"). **Upper:** the palatal
  edge follows the gum line along the E/6 segments and round the windows; only the plate behind the incisors stays,
  open behind the Es - the U runs from the D/E contacts straight out past the back of the scan, corners rounded - and
  a bridge of plate at least 5 mm wide joins it past each window to the gum line along the Es (`p1_plate_mm` > 0
  would put arms that wide along the E/6 segments instead). **Lower:** a lingual flange 4-10 mm deep (as deep as the
  scan goes, 1.5 mm short of its edge), eased round the arch, a notch at the lingual frenum; the window stops 1.5 mm
  onto the tongue-side gum so a bridge of flange joins the incisors to the back teeth. The flange ends with the teeth:
  behind the last tooth on each side it eases to the gum band over 4 mm of arch, so the line wraps the last molar's
  distal as the first trim does (one scan held the pad behind a 6 12 mm back, and the flange ran out along it - a lobe
  of retainer behind the molar, 10/21/2026). When the scan holds too little
  tongue-side gum under the C/Ds for that bridge the case says so; when the windows would still cut the retainer into
  pieces, the line is the first trim without windows and the case says to cut the C/Ds by hand or use block-out.
  **One piece:** the retainer is the largest connected part of the covered region; a part the scan's edge zone cuts
  off from the rest (the gum behind a molar on one lower) is left out of both lines and the case says so - built
  round the main part with a cut line that still went round the stray part (its region closed 2 mm, which bridged
  the gap), the line hung 12 mm off the model in the air. Both lines are put onto the model's surface whatever the
  drop under a point (over a scooped 7 the first-trim line hung 5.6 mm in the air with the usual 4 mm snap).
- **Cutouts (CUTT, the default).** Two lines: the model is built round the *first-trim* outline (the whole arch, so
  the sheet forms over it as on the first trim), and the Trimlign cuts the line *with the windows*. **The window is
  the same stretch of arch on every case** (the doctor, 10/21/2026: "the cutout starts half a millimeter after the
  lateral, regardless if there's a tooth there or not - that's the space for the canine - and continues to about a
  quarter into the crown of the E; that is the extent of the cutout at any given time, regardless of what teeth are
  there or not"): by angle round the arch's centre, from the 2's distal face to 30 % of the way into the E's
  crown (its mesial third; to the 6's mesial when there is no E/5), whatever stands in it - the C, the D, the space a
  C has left, a 5 half in. The chips on the page do not change it (they say which teeth a block-out covers). **Or the
  doctor's own dots** (the Phase I tab, 10/21/2026: "I can identify the width of the cutouts by 2 clicks - the
  mesio-distal span"): two dots on a side and the cutout runs from the nearest to the farthest of them round the
  arch, the dots its walls (a crown is cut at the dot as the E is at its 30 %), the line 0.3 mm beyond each wall on
  what stays; on block-out the block stands over the span, as below. One dot alone is not enough
  and the case says so. An **Ends here** dot on a side leaves everything behind it out (the teeth behind it count
  as uncovered, like the 7s) and ends the flange there. A **6 is here** dot names the first molar on a side: the
  side is counted from that tooth (anything behind a 7; in front of it one less per tooth and one more per tooth's
  width of space - `count_from_six`, the same count anchor_six makes, 11/4/2026) - on one upper a space
  between the 2 and the C counted as a tooth already gone, the 6 became a "7" and the retainer cut it off
  (10/21/2026). The dots are vertex numbers of the scan file, kept with the case like the painted areas (`p1span`,
  `p1end`, `p1six`; `/api/jobs/{id}/p1dots`), re-indexed through a cut. **The
  window is scooped to a trough** (`scoop_trough`; the doctor, after watching the Trimlign's simulator: "the gums in
  that area need to be scooped out as well, to allow for the passage of the tool head"): everything in the stretch -
  the crowns, the E's mesial third, the gum, all of it on the cheek side and out to the window's edge on the tongue
  side - is cut down to a floor 1 mm below the lowest point of the first-trim line on the cheek side of the window
  (the gum line there), so the tool's head and shank have room inside the window to reach the line round it. The
  teeth that stay keep their surface (the 2's distal wall and the E's cut face are the trough's walls); the gum beside
  the trough keeps its height, the floor easing up to it over 2 mm. Nothing stands in the trough beside the 2's wall:
  the trough runs right up to the 2's own surface, its wall is the 2's distal face down to the floor (a 0.5 mm strip
  of gum kept at its height beside the 2 - the "half a millimetre after the lateral" - stood as a ledge in the trough
  under the line, where the bur would crash; the doctor, 10/21/2026: "the trim line does not follow it"), and the
  same beside the 6 where a 7 is scooped. **The line runs on the rim**: beside the 2 on the 2's distal face at its
  rim, at the E on the E's own crown 0.3 mm past the cut, on the tongue side along the gum line
  (1.25 mm onto the palate; 1.5 mm onto the lower's lingual gum). Both lines are traced on the scan as it is and put
  onto the scooped surface after (its nearest point - the rim): traced on the scooped surface, a contour crossing an
  edge of the trough's wall (the dropped rim next to the E's kept crown, 9 mm apart in height) sat part-way down the
  wall and the line dived 5 mm into the trough and back at the E's cut edge. A chosen tooth's label on these scans
  runs a few mm onto the gum (a C's label was 12 mm across): its crown is what stands within 4.5 mm of its top and
  within 5.5 mm of the centre of its top (`crown_of`), the rest is gum. A space where a chosen tooth already stood is
  the gum between its two neighbours, and the first-trim line bridges it along the ridge's crest
  (`edentulous_gaps(ridge_band=1)`). Beside each window no sliver of plate under 2 mm wide is left.
- **Block-out (BOTT).** No windows cut: one solid block per side **over the window's stretch** - the same stretch the
  cutout would take, from the 2's distal face to 30 % into the E, or between the doctor's dots - whatever stands in it:
  the C and D, the space where they already were (the premolars come in there; the block stands over the ridge's
  crest band, 3 mm in and out of the teeth's centre line), the E's mesial part - and ending at the stretch's ends, not
  at the end of a tooth (the doctor's recording, 10/21/2026: a dot a quarter into the E put the block over the whole
  E, and the side whose C and D were gone - an 11 mm space - got no block at all, since the block was built over the
  chosen teeth's crowns). A tooth counts as under the block only with a real part of its crown in the stretch (the
  E's quarter, yes; the 2 whose last vertices touch the stretch's start, no - it stays a neighbour kept clear). Built
  into the model in place of the putty (`block_outs`) - not shaped to the teeth under it (the doctor: "a solid block,
  almost like a blob that is smoothed out on the top ... don't try to match the anatomy"), with **2 mm of room round
  the teeth** as the mouthguard's band has round the brackets ("clearance on the buccal, on the lingual ... so if the
  teeth are coming in sideways they're not hitting the tray"). The block is the convex hull of the stretch's surface
  above the line - the crowns, the crest - pushed out on every side and lifted on top: the push is the full 2 mm from
  the top (a ridge's crest) down to 2 mm below it, then **tapers to nothing
  at the trim line**, the gum between the cervical and the line taken into the hull - the block's sides run down into
  the model like putty feathered onto the gum, its foot on the gum right at the line, so there is no shelf and no space
  under a foot and the sheet's cut edge points apically, not at the cheek (the doctor, 10/21/2026: "edges that are
  overhanging with a space under them are where the patient's lip gets irritated - a smooth transition apically into
  the model; the edges of the retainer should not be pointing towards the cheeks or the lips"). Under its footprint
  the block is filled down to the model (the embrasures, the undercut under a crown's bulge down to the gum, never
  below the line); it stops 0.8 mm short of the 2 and the E. **The trim line matches the block**: a point of the line
  that would lie inside the block is put on the block's side (`_line_onto_model`; the case says how many) - "the trim
  line kind of disappears into the block-out". On top the block stands as high as the bite allows - over every crown
  point at most half of the room up to the opposing tooth (less 0.2 mm), at most 2 mm, never under 0.3 mm over the
  cusps - so with both retainers in the C/Ds are never the only point of contact (the doctor: "as large as possible
  without really being the only point of contact"). The bite is the case's other arch, as scanned (AlliedStar and
  iTero export the two in occlusion); without it the top is a flat 0.5 mm and the case says to check the bite; when the
  opposing teeth still dip into the block's top over the fossae (a tight bite) the case says by how much, to judge on
  the occlusion before cutting. The blocks show on the page as the block-out. A chosen tooth's label that runs onto the
  gum (a C's label was 12 mm across) is trimmed to its crown before the line is drawn, so the gum line hugs the real
  cervical: the line sat 2-5 mm below the C/Ds' cervical on one scan, and the block's foot with it.
- **No sharp turns** (the doctor: "it's not adapted tightly to the teeth, so it doesn't need to be semi-scalloped - only
  the buccal of 2-2 and the buccal of the 6s and E/5s"): both lines are smoothed along their length with a 2.5 mm
  Gaussian everywhere - round the windows' corners, behind the last tooth, on the palate / tongue side - except on the
  cheek side of the teeth that stay, where a 1 mm smoothing keeps a gentle scallop (`round_line`; the weight fades over
  3 mm); the result is put back onto the surface.
- **The line on the model as it ships.** Every point of the trim line is checked against the finished model, base
  included: a point inside it goes onto the surface - where a block-out's foot reaches over the line, to the
  block's side; where the base swallows the scan's low back edge, straight up onto the base's top (an upper's U
  closed across the back of the scan ran 2 mm inside the base for 5 mm at the midline, 10/21/2026 - the bur would
  have driven into the base; moved to the nearest surface instead it zig-zagged between the top and the back
  face). The case says how many points moved.
- **No hairpins.** The palate region inside the first-trim line is the line's own lingual pass in its own order
  (sorted by angle from the arch centre it cut chords across the concavity round the D's palatal bulge and left a bare
  strip between the gum band and the plate - the line round that strip was a hairpin on one case, 10/21/2026), and a
  bare slit narrower than 3 mm between two covered parts is covered. Every line is checked for places where it doubles
  back on itself (two points under 1.6 mm apart but more than 6 mm apart along the line); the case warns when it does.
- **The mixed dentition's widths** (`segment.EXPECTED_WIDTH["lower_mixed"]` / `upper_mixed`, 10/27/2026). The tooth split
  checks every segment against the width expected at its place along the arch, and with the permanent widths (three 7 mm
  premolars behind the canine) a 10.5 mm lower E at 25-36 mm from the midline read as "far too wide for its position" and
  was split at its central groove into two teeth - the retainer's cutout then ended in the middle of it (Josiah's LRE,
  10/27/2026; the doctor: "where there is a partially erupted tooth it keeps thinking LRE is 2 different teeth"). On a
  Phase I scan the split uses the C / D / E widths (6.5, 8, 11 mm on a lower; 7, 7.5, 10 on an upper) and a weak
  boundary inside a single back tooth is dropped from 16 mm out, so the E stays one tooth; an erupting tip beside it
  stays its own small label.
- **Counted from the first molar** (`phase1.anchor_six`, 10/27/2026). Counted from the midline, with every space of
  2.5 mm or more taken for a tooth already gone, a 3.9 mm space behind a lateral made the first molar a "7" - and the
  retainer stopped at the E and left the 6 bare (Josiah's lower). In the mixed dentition a side holds at most six teeth in
  front of the 12-year molar (1, 2, C, D, E, 6), so the count is anchored on the last tooth: with six real teeth or
  fewer on a side the last is the 6, the one in front the 5 (the E), the teeth between the 2 and the E take 3 and 4 (a
  lone one keeps a detected space in front of it: it is the D); with seven the last is a 7 only when it is a small tip
  behind a full molar (a 7 breaking through) or stands more than 48 mm of arch from the midline (49 on an upper -
  a child's 6 sits at 41-45, a 7 at 52-56), otherwise the smallest extra label between the 2 and the E is a bump of gum
  taken for a tooth and is made gum again. Nothing moves on a side with fewer than four teeth, eight or more, or whose
  last tooth is no molar (a partial scan) - the case says so; a "6 is here" dot and the Teeth tab still have the last word.
  **A space behind the C counts** (`count_from_six`, 11/4/2026): "the one in front of the 6 is the E" had made a D the
  "5" across a 6 mm space where the E had been (the 5 on its way; an upper's right side), and the retainer was drawn
  round the D as the E/6 segment until the doctor renumbered it by hand. Now a space of 4.5 mm or more between two teeth
  behind the 2 is a tooth already gone (one position per 7 mm of space), and the teeth in front of it are counted past
  it from the 6 - the D is the 4 across the E's space, the C the 3 across a D's and an E's. A space in front of the C
  (the canine's, a diastema) does not count this way: the 1 and 2 keep their count from the midline, and no tooth is
  pushed below its place from the front. The case says "a space of 6 mm between the 4 and the 6 - a tooth already gone
  there". The **"6 is here" dot** counts the side the same way from the dotted tooth (7, 8 behind it) instead of
  shifting the whole side by one number, so it also fixes the teeth in front when the 6 was already right - and no
  longer pushes the front teeth to 0.
- **The bridge to the molar behind a space** (11/4/2026; the doctor: "the tray maker keeps missing the 6 even though I
  clearly marked it"). On an upper the plate beside each window is `in_lin & ~in_open`: the palate inside the
  first-trim line's palatal pass, less the opening, which keeps clear of the window by `bridge_mm` (5). Across a space
  in the window's stretch (the E gone) that line runs 2-4 mm into the palate off the ridge, so the bridge built only
  inside it thinned to a thread of about 1 mm on its way to the 6, the no-slivers rule cut the thread, and the 6's band
  was an island the line-maker dropped quietly (its loop was 411 points to the main loop's 1732 - under the quarter
  that warned). The bridge is now also the window's polygon grown by `bridge_mm` on the tongue side (`in_bridge`),
  whatever the first-trim line did there, so it runs along the window's edge to the molar's gum band 5 mm wide; on
  an arch with the E in place nothing changes (the left side of the same case moved by 0.3 mm). And no island goes
  quietly any more: a stray piece of the region with one of the retainer's teeth on it, or a second loop of either
  line round one, names the tooth in a red warning ("the cut line leaves R6 out ...").
- **The traced outline** (the Phase I tab's *Cutout outline*, `path_idx`): an ordered run of dots per side. Its first
  and last dots are the cutout's walls, as a span's are; the run between them is the edge on the tongue side, taken as a
  radius from the arch centre by arch angle (where the run doubles back the innermost wins) - the window is everything
  on the side between the walls that lies farther out than that edge, teeth and gum, out to the cheek. The tooth in
  front of the first dot (the 2) and the teeth whose middle lies behind the last dot (the 6 behind the E's quarter)
  stay whole, so a label that spilled a few vertices forward is not scooped with the window. **Since 11/10/2026 the drawn line
  itself is the window's edge, all of it** (seen from above, the line closed from each of its ends straight out past the
  arch is the window's region): a line drawn across a crown cuts the crown there and what lies on the other side of the
  line stays - before, only the line's nearest and farthest angle and innermost radius were read and every tooth between
  those angles was cut whole (an outline that came back across the E to the cheek took the whole E). The lines then run along
  the traced edge and up the walls onto the first-trim line by themselves. **Since 11/10/2026 the 5 mm rule below
  holds for a traced side too** (the doctor: under 5 mm "it's not going to be able to do a cutout, which is good - that's
  what I instructed"): the flange left under the outline on the tongue side (`traced_bridge_mm`) counts like an
  automatic side's. **Later the same day the rule became a choice** (the doctor: "still do the cutouts but also give that
  warning ... don't just automatically switch to block-out. Give them an option"): under 5 mm the cutouts are made, the
  case warns (`thin_flange_mm`) and the Result panel offers **Keep the cutouts** / **Switch this arch to block-out**
  (`p1.p1_method_by_arch = {arch: "bott"}`, that arch only; a switched arch offers Back to cutouts). And **cutouts that
  cannot be cut at all** (they would cut the retainer into pieces) are made
  with block-out as well, not left as a first trim with neither (`cutout_failed_first`).
- **The block-out is domed like teeth** (11/10/2026 - the doctor: "the purpose of the block-out is to provide room for the
  teeth underneath to erupt, so having it flat does not work - it should have a dome shape, which is why I said maybe use
  the teeth shape ... not a perfect tooth shape, a blend"): `block_outs(form="teeth")` stands a row of the tooth library's
  canine / premolar shapes (`assets/pontics`, one per ~7.5 mm of the block's stretch) over the block and blends them - each
  as wide and thick as the block there and as high as **the line from the top of the tooth in front of the block to the top of the tooth behind
  it** (the doctor, 11/10/2026, drawn on the model: "the height should be somewhere near the green line, going from the
  cusp of the molar to the incisal edge of the laterals"; 0.25 mm under it). Each side is at least as high as the other side's block at the same place round the
  arch ("the right side should be higher - the left is higher because there is a canine on that side, the right doesn't
  have any reference"). **Up to the neighbouring teeth, and a tooth's width cheek to tongue**
  (11/11/2026: "the block-out should go higher closer to the lateral ... also fatter bucco-lingually - to better
  accommodate the erupting teeth"): the shape is stood right to both ends of the stretch, the stretch is carried on to
  0.5 mm short of the tooth at each end (when within 4 mm), each shape is at least 9.5 mm (lower) / 10.5 mm (upper) thick,
  and the dome's footprint may grow up to 3 mm past the block as built - on the ridge only, not over a neighbouring tooth
  (`dome_wider_mm2`). The block as built stays as the foot (outline, taper to the line, a 1 mm skin). **The bite does not trim the dome** (the doctor's arrow at the dip the opposing teeth had cut
  into it): how far the opposing teeth, as scanned in occlusion, close into it is in the log and a warning
  (`dome_bite_mm`). One general shape, no valleys ("don't spend too much time figuring out the cusps - a general shape is
  fine"): the premolar's shape stood every 2 mm along the stretch, its relief at 60 %. Never closer than 0.8 mm beside /
  0.4 mm over what stands under it. `p1_block_shape: "block"` in the settings file gives the old block.
- **The 5 mm rule** (the doctor: "min 5 mm - if below that reject the cutouts and just do block-out"): on a lower the
  flange left under the windows on the tongue side (what the scan holds below the window's edge, the 10th percentile
  along the C/Ds) must be 5 mm or more; when it is not, the cutouts are rejected and that arch is made by block-out,
  and the case says so with the figure. Two of the three test cases' lowers fell to this (0 and 2.3 mm); the iTero
  case's lower (5.8 mm) kept its cutouts. The upper's bridge of plate past each window is 5 mm by construction.
- **Tooth numbering on a Phase I.** The teeth are counted from the midline (the width-based renumbering is for the
  permanent dentition: a lower E of 11 mm read as a first molar, and the D behind a C became a "5"), a space of 2.5 mm
  or more between neighbours counts as a tooth already gone (three of four Phase I cases had one), and a tooth label
  that stands 3 mm or more inside the arch and low (palatal gum beside a 2 the tooth model took for a tooth, on both
  sides of one scan) is made gum again before the count (`drop_ghosts`).
- Checked on 3 Phase I cases (two AlliedStar, one iTero; 6 arches): every one got its windows from the 2 to the E's
  mesial third (or the C's space) with the model scooped to a trough; every model came out watertight, no line
  doubles back. One lower scan holds no tongue-side gum under the C/Ds at all (the flange is the 4 mm minimum): its
  line carries the warning. The Phase I line takes about 5 s on top of the usual run. Settings:
  `phase1`, `p1_method` (`cott` / `bott`), `p1_teeth` (`["R3","R4","L3","L4"]`), `p1_plate_mm` (0), `p1_apex_shift`,
  `p1_cut_palatal_mm` (1.25), `p1_flange_max`, `p1_scoop`, `opposing_scan` (BOTT: the other arch's file).

**Missing teeth.** A missing premolar or molar used to end the tray at the gap: the gum-line contour closed round
the teeth in front of it and everything behind was dropped from the line and the model. `edentulous_gaps` finds
neighbouring teeth on a side whose footprints are more than 3 mm apart, marks the ridge between them (inside the hull
of the two crowns in plan view, from the neighbours' cervical level up - or the top 2 mm of a resorbed ridge) as
tooth for the purpose of drawing the line, so the line runs across the ridge to the teeth behind, and - for gaps of
5 mm or more - keeps the missing tooth's position (one per ~7 mm of gap), so the molar behind a missing premolar is
still a molar for reservoirs, the tooth mark and crown sizes. Undercuts facing the gap are filled by the normal
block-out when it is on. A pontic can be stood in the space from the Pontics tab (below) - that is the pontic-like
filler the retainer needs there, when it is wanted.

**Pontics** (`bleachtray/pontic.py`, the Pontics tab, 11/6/2026). The library is `assets/pontics/` - the 28 pontics of the
Christian Brenes Pontic Library (Meshmixer, 2016; #2-#15 upper, #18-#31 lower, no third molars) decimated to 8000
triangles each and put in a frame of their own by `tools/make_pontic_lib.py`: X along the arch, Y facial (outwards), Z
occlusal, the origin at the deepest point of the base (the **seat**); `lib.json` has each shape's natural width / height /
thickness (w0 / h0 / t0). The orientation came from the library's own arch sets - every pontic is an exact translated copy
of its tooth in the maxilla / mandible set (vertex order kept, 0.0000 mm), so the set's outward direction at the tooth is its
facial direction; the sets stand in occlusion (-Y of the file is occlusal for an upper, +Y for a lower). The page keeps one
entry per pontic with the scan (`paint[path]["pontics"]`: `{id, n, slot, w, h, t, sink, mirror, m}`), `m` being the frame in
the **scan's own coordinates** (row-major 4x4, columns X / Y / Z / seat) - the page draws on the rough-oriented scan and
goes through `T_rough` (from `GET /api/jobs/<id>/pontics`) each way, so a cut or a take-off, which re-indexes the scan but
moves no vertex, leaves it valid, like the label on the model. The page places one at a slot - X from the neighbours'
centres, Y outwards from the arch's centre, Z up, the seat `sink` (2 mm) under the surface point - sized to the space
(the neighbours' extents along X less 0.6 mm; the height to the neighbours' tops; the thickness the shape's own, following
the width half-way), its number from the slot (universal: UR 9 - pos, UL 8 + pos, LL 25 - pos, LR 24 + pos; an 8 gets the
7's shape). **The move gizmo** (`buildGizmo` and friends, after the doctor's clip of a tooth-setup tool): on the selected
pontic, its own axes through the middle of the crown (seat + 0.45 h) with a cone at each end to drag - the mouse ray's
nearest point on the axis line (`axisParam`), 0.1 mm steps along the pontic's own axis (`nudgePontic`) - and three arcs
(18-72 degrees between two arrows, at the mean of their distances) to drag round an axis - the ray's hit on the plane
through the centre, its angle in the plane's basis (`planeAngle`), 1 degree steps about the pontic's own axis through
the crown's middle (`rotatePontic`: `M · T(c) · R · T(-c)`); the hit shapes are fatter invisible meshes, the handle
under the mouse (or dragged) is yellow, the OrbitControls are off for the drag. `p.home` is the frame at placement
(or as loaded), moved along with the Into-gum slider; `ponticOffsets` = `home^-1 · m` (mm along the axes, ZYX Euler
degrees) for the chips at the arrows' ends (green 0, blue +, brown -, like the clip) and the box's line; Reset position
puts `m` back to `home`. Not sent to the server. Apply sends a changed file's whole list (the server replaces what it kept, `[]` clears) and `_scan_params`
hands it to the pipeline as `params["pontics"]`. In `process` (after the block-out, before the body): each shape scaled
to w / h / t about its seat (mirrored in X when a shape from the other side is used - `pontic_mesh`), placed by `T_total @
m`, **fused** into the scan surface like a block-out fill (`fuse_many`, 0.6 mm fillet, 0.2 mm into the body) with the
foot reaching **8 mm** down and the grid reaching that far under it (`reach_below`): every column under the pontic's
silhouette is filled to the gum, so the crown's bulge stands on a wall flush with its contour - the pontic brings its own
block-out, a thermoformed sheet must not get under it - and a seat a little high over a resorbed ridge still reaches it.
Then one extra solid in the body union (its footprint joins the walls' keep zone like a fill's), written as
`<name>_pontics.stl` (ivory on the Result), `rep["pontics"]` (count, each one's shape / slot / sizes / seat / fillet) and a
warning when one could not be made or joined. Not on a whitening tray (`reservoir_height > 0`) or a mouthguard: the
report says `skipped`. The trim line is found before the pontic exists (the ridge between the neighbours is already carried
as tooth for the line, `edentulous_gaps`), and `_line_onto_model` puts any point the pontic's foot covers onto its surface.
Checks: `tools/test_pontics.py` (a shape on a synthetic ridge: sizes, mirror, fuse, union, no air under it, 17 checks),
`tools/test_pontics_arch.py` (the whole `process` on a synthetic upper built from the library itself with the UL5 left
out: the pontic in the model, watertight, the line round it), `tools/test_pontics_page.py` (the real server with a
synthetic case in headless Chromium: the + badge, the placement, the sliders, mirror, turn, Shift-click, Delete, Apply,
the kept list back, Clear / Undo, no page errors).

**Exposed root.** A bleaching reservoir must not sit on root (sensitivity). The reservoir stops 1 mm short of the
gum line everywhere (Settings → Reservoirs). Recession itself is the doctor's call: by default the app does **not**
pull reservoirs off roots on its own - on a patient with recession, open the Reservoirs tab and **Erase** where the gel
must not go (the erased patch keeps the reservoir 1 mm away, a setting). The automatic detection is still there as
Settings → *Exposed root* → On; it was switched off because a gum line the model drew too low looks exactly like a
long root to it, and the priority is getting the gum line right first. Switched on, it looks for root showing on the
facial side two ways: the mid-facial profile (an exposed root runs near-vertical or inward for ≥ 0.75 mm above the
margin before the enamel climbs outward; a healthy crown climbs from the margin) and the clinical crown length
against the typical anatomic crown + 1 mm. Where root is found the reservoir stops above it plus a leeway (1 mm,
a setting), and the result line names the teeth. On 15 scans: 0-2 of 10 reservoir teeth flagged on young
orthodontic patients, 7 of 10 on an adult with generalised recession. Paint *No reservoir* for anything it misses.

**Short crowns and premolars.** The incisal / occlusal cut is judged against each tooth's own facial slope (an
incisor's face is near vertical, a lower premolar's leans in and faces up ~35°), so a premolar keeps its face rather
than a sliver at the gum. On a short clinical crown (young patient, gum still high - 4-5 mm of premolar face) the
ramps from the gum set-back and the incisal clearance shorten in proportion, and each tooth reaches full height on
its own plateau; the reservoir is still smaller there than on a tall incisor - there is less tooth - but it is there,
and the same on both sides. (The scan-colour step is seeded, so the same scan now gives the same result every run.)

**Strokes on both arches, one Apply.** Brush strokes are kept per scan file while the case is open: paint the upper, click the lower's model button and paint that too, and *Apply & re-run* sends both (the page posts a list of edits, one per scan file; the whitening tray and the retainer of an arch are made from the same file and share its strokes, a mouthguard made from the scan with the braces on has its own set). The count line under the brush says how many strokes wait on the other arch; Send and Save as lesson refuse while any are unapplied. Only the models made from a painted file are re-made.

**Clearing a block-out.** The Block-outs tab has a *Clear* brush: a painted block-out (pale green once applied) is taken away where the stroke goes, on the next Apply. Automatic block-out never fills the labial or lingual face of a crown itself: a proclined incisor's labial face leans out over the gum and reads as an undercut along the pull, but filling it would put a flat wall on the whole labial (seen 10/18/2026 on test strokes). An overhang whose underside faces across the arch (outward or inward) is such a face and is left alone; the proximal walls of an embrasure face along the arch and a pontic's underside faces down, those are filled. A painted stroke on a labial face is still honoured - the doctor asked.

**Tooth numbering: the midline and missing teeth.** Positions (1 = central .. 7 = second molar, per side) used to come from counting outward from a midline found by the angle about the arch's ring centre. On lower arches that split was one tooth off more often than not (incisors are 5 mm wide: a 2-3 mm error in the centre or the yaw flips one to the other side), and then one side's first molar was a "5" with a reservoir and the other side's second premolar a "6" without - the asymmetric reservoirs seen on 10/18/2026. Now every gap between neighbouring teeth is scored as the midline: distance of its contact from the arch's own mirror axis (`symmetry_frame` on the tooth vertices), how unlike the two sides' mesiodistal widths are when paired from there, and a lopsided count (`segment._midline_split`); on 24 arches this gave 7/7 wherever the old split gave 8/6. After that, `number_by_type` aligns each side's width sequence to the textbook widths (`TOOTH_WIDTHS`, averaged with the other side's own widths when that side is complete and plausible) by dynamic programming that may leave positions empty at a per-position cost (`SKIP_COSTS`: premolars cheap - extractions; canines and upper centrals dear), never un-does a gap `edentulous_gaps` found, and only overrides the count when clearly better. So a lower with a missing incisor and the space closed keeps its molars at 6-7 and the canine at 3; the result line says when it happened and the report keeps `renumbered`.

**Erased reservoir.** A *No reservoir* (Erase) stroke is the doctor's line: the reservoir ends at the edge of the stroke, with its 0.6 mm slope on the kept side - it used to stay a further `recession_leeway` (1 mm) away all round the stroke, which ate the reservoirs on a recession case to small ragged islands (10/18/2026). The leeway now applies only to root the app found on its own (switch in Settings).

**Needs scikit-image** (its marching cubes builds the fill solids). It was missing from `requirements.txt` until
10/19/2026, so the lab PC made every retainer from 10/18 without block-out - painted outlines included, since one
failure took the whole step down - and only the log said so. Now each part (contact fill, gap fill, painted) is
made on its own, and a part that cannot be made is a red warning on the case.

**Interproximal fill (the automatic block-out).** The way aligner labs fill their models (uLab's "digital fill"):
one wedge under every contact, by construction - not found by hunting for undercuts on the surface, which put fins
on the line angles of crowns (10/18/2026). `bleachtray/interprox.py contact_fills`: for each pair of neighbouring
teeth (consecutive positions on a side, the two centrals across the midline; an open contact wider than 1.5 mm is
left alone) the contact - the closest points of the two crowns' upper halves - sets a local frame; level by level
(0.25 mm) below it the two crowns' outlines in the level are the convex hulls of their surface points in a 4.5 mm
slab, and the notch between them on each side (buccal / lingual) is the region within *reach* of both outlines,
closed by a flat face across its mouth (the hull of that lens) - so the fill is flush with both crowns and can
never be a sheet on one of them. Each side ends where the papilla has closed the notch (gum on the notch's axis
reaching its mouth); the fill is a **triangle** standing on that level (and a step into the gum): full reach at the
gum, narrowing to a point at the contact (or at `top` mm above the gum when that is set lower) - as the doctor drew
it; it reaches `reach` into both crowns, so the union makes one solid - the fill goes into the teeth and its edges
are inside them, nothing thin sits on the outside. **Next to an edentulous space** (`gap_fills`, one per tooth
flanking a gap from `edentulous_gaps`): the second rule of the drawing - a straight vertical face starting
`fill_retention` (0.5 mm) below the tooth's height of contour on the gap side, so the top of the undercut stays for
grip, the undercut between the face and the crown, then the ridge sloping away under it, filled down to where the
ridge reaches the face, flush with the crown's width; a crown that widens all the way to the gum has its face at its
foot. (Not yet seen on a real undercut next to a gap - the scans at hand have high ridges; check on the next case
with a missing tooth.) The stacked notches are voxelised (0.2 mm), marching-cubed and
Taubin-smoothed; all fills go into the body union as one extra solid and are shown teal. **Every fill is fused into the
model first** (`bleachtray/fuse.py`, 10/27/2026 - the doctor: "the block-outs are still floating ... they need to be
knifed-edge into the body of the model, with NO gap between the edges of the block-out and the model"): built as solids
of their own, the fills met the model at an angle - a wedge's top stood a little short of the height of contour (the
0.3-0.5 mm kept "for grip" read as a crevice), its foot stood on the gum as a step, the marching-cubes surface pulled
back a hair from the enamel it was meant to touch - and in the viewer and on the print they read as pieces stuck on
with a dark seam round them. So on a 0.1 mm voxel grid round each fill the body's own occupancy is taken from the scan
surface (column by column: the winding of the surface crossings above each voxel, solid under the lowest crossing), fill
and body are closed together with a 0.6 mm ball (0.35 mm for the Phase I block, kept off the 2 and the E it must not
bridge to), and what the closing adds - the fillets at every concave seam, every slit of air narrower than 1.2 mm
between the two - becomes a collar carried 0.2 mm into the fill and into the body on either side, meshed and unioned
with the fill itself (which keeps its own smooth surface; only the seams are re-made). What the body union then adds
is a shape whose every edge ends in the model's own surface: the top at the height of contour, the foot feathered onto
the gum, nothing coincident and no sliver of air. The retention ledges are gone with it (`fill_retention` 0.5 -> 0,
the painted fill's `taper_start` 0.3 -> 0). Settings: `fuse_blockout` (on), `fuse_radius` 0.6, `fuse_overlap` 0.2,
`p1_fuse_radius` 0.35; the report's `blockout.fused` says how much fillet went in. **The foot reaches the body** (`_foot_to_body`,
`foot_mm` 3): under every column of a fill, the air between the fill's lowest voxel and the body's top below it is the
fill's too - a contact wedge stood on the papilla's tip and its full-reach foot hung a millimetre or two over the gum
sloping away on either side, a flat underside with a gap beneath (Anvalina Faltz's lower incisors, 10/27/2026: the
cross-sections showed the plank standing off the gum with air behind it). Checked on three lowers and an upper (Josiah,
Anvalina) with 7-13 contact fills each and on a Phase I block: the notches and the air behind the fills are gone from the
cross-sections, the bodies watertight. Settings (retainer):
**Interproximal fill** on/off (**off by default** - it is rarely wanted on every contact; the usual case is a chosen
spot, outlined on the Block-outs tab), **Reach out of the embrasure** (uLab's Buccal / Lingual, 1.25 mm),
**Fill height above the gum** (20 = to the contact). The report says "N of M contacts filled, K faces next to
a gap" and lists the contacts left out and why. The whitening tray gets none (soft tray). Anything else - under a pontic, round an
implant crown - is painted on the Block-outs tab and filled by the column method below.

**Painted block-out - built in 3D, next to what was painted** (`fuse.paint_fill`; 10/27/2026, rebuilt 10/29/2026). The
fill IS the undercut's air: on a 0.1 mm voxel grid, the air that has body above it and body below it in its column (the
space between a crown's bulge, a pontic, an implant crown's emergence and the gum under it) - but only **the air next to
the painted surface**: within 1 mm of it (`blockout_reach`), between the painted area's own lowest and highest points
round about (0.3 mm under, 0.5 mm over), and in each column made solid down to the gum when the gum is within 0.6 mm
under that. Out to the crown's own silhouette: a wall straight down from the height of contour, flush with it,
standing on the gum - nothing proud of the tooth, nothing over gum that has no body above it. The painted surface is
the triangles with all three corners painted (none over 1.2 mm: the scanner bridges what it did not see in an
embrasure with long thin triangles). Smoothed (`smooth_vox` 1.2, then 20 volume-keeping Taubin steps - at 0.7 / 6 the
grid showed as vertical grooves that would print under the sheet), then fused like every fill (no extra foot: it already
stands on the gum). The Block-out amount pushes the wall out into the air beside it or pulls it in. A piece under
0.15 mm deep (no real undercut) or 0.3 mm thick is dropped and named in the report (`blockout.painted_dropped`), and
the case says so when nothing is left.

*Why it was rebuilt* (Santiago Kemler's upper, 10/29/2026 - the doctor: "look at the difference between what I painted
and what it gave me ... still misses the middle of that tooth"): two cervical bands painted line angle to line angle
came out as tall slabs at the two corners, running from the contacts to the model's floor, with nothing in the middle.
The fill used to take every undercut voxel anywhere in the painted footprint's columns - the embrasures up to the
contacts, the air in front of a receding gum down to where it bulges out again - and then cut the sloped face of the
doctor's 10/18 sketch from ONE height of contour per piece, the tallest (at the contact), so its plane cut away the whole
middle of the band, where the real contour is lower. The sloped face is off now (`blockout_taper_foot` 0): since every
fill's foot was made to reach the body on 10/27 the air it left under the face was filled again anyway, and a face
hanging over air reads as the "floating" plank; when it is asked for, it is laid from each column's nearest contour at
that contour's own height. Each model's report keeps `blockout.painted_version` (2): a model made by the old fill counts
as changed, so **Settings → Apply to this case & re-run** re-makes it with no other edit. Checked on the case itself
(both bands now follow the painted area, middle filled, nothing below the paint) and by `tools/test_paint_fill.py` (a
synthetic crown, neighbour and receding gum: the middle filled, no curtain, no climb, flush, watertight - the old fill
fails it on the middle). The heightfield method stays for the automatic mode (off by default):

**Painted block-out (heightfield, the automatic mode).** The space under an overhang the doctor marks out - a bridge pontic, the emergence of an implant
crown, a black triangle - is filled like block-out resin (`bleachtray/blockout.py`). Marking it out is the **Outline**
tool on the Block-outs tab (the default there): Shift-click corner after corner round the area - each corner is joined
to the last along the surface as a thin painted line - and click the first dot again to close; everything the loop
encloses becomes the painted area (the same component fill as a brush stroke that comes back onto itself), Esc drops an
unfinished outline. The corners are kept with the case (`paint[path]["outlines"]`, corner vertices, sent with the
strokes and remapped like them through a take-off or a cut) so the outlines drawn over time can teach the automatic
block-out where they are wanted; the *Block out* brush is still there. On a 0.3 mm grid every vertical
through the model that passes an underside and then free air before the next surface is a candidate; it is filled
from that surface up to the underside under a painted *Block out* stroke, whatever its depth. A fill only
goes under an overhang within 1.5 mm of a tooth and only where a real surface shows under it - the vestibule's own
overhangs (the scan's rolled edge, a frenum) are not the tray's business - and no fill ever reaches below the model's
floor, and an automatic fill stands on nothing more than 2 mm below the gum line (the cervical margins round
about) - the root prominence's hollow further down is below the trim line. The fill is shaped the way the doctor
drew a blocked-out pontic and implant crown: not a vertical wall under the contour but a **straight sloped face** that
starts 0.3 mm under the height of contour and runs down and in to the gum, its foot 65 % of the undercut's depth in
from the contour (`taper_start`, `taper_foot`) - inside the foot the fill stands on the gum, outside it hangs under the
crown with air beneath, and at the contour it thins to nothing, so the tray formed over it still has some grip under
the contour and nothing stands proud of the tooth. (`taper_foot=0` gives the old vertical wall with a bevel at the gum.)
The sloped face is laid on the fine 0.1 mm grid as geometry, after the heights are smoothed, and the depth each column
sits in from the contour is measured from the fill's own outermost columns on a silhouette with its holes filled (a
coarse occlusal used to read as the edge). **Painted block-out wall** (Settings, mm, default 0) moves the contour the
fill reaches to: positive stands it out beyond the contour (the ring carries the fill's own edge height, only where that
height is in the open), negative leaves that much of the undercut for grip. The undercuts are found on the teeth
*as scanned*: a whitening tray's raised reservoirs are taken off again for the detection, because their feathered
edge read as a shallow overhang all round the cervical third and a painted area grew thin scoops under every
reservoir (10/18/2026). The fill is one heightfield solid (0.1 mm grid, rounded outline, heights smoothed within the
fill only, then a volume-keeping Taubin pass that takes the grid's staircase off the walls) unioned into the body before the outline cut; a steep underside (a tipped molar's mesial face) crosses only every other grid column, so the columns between join the fill with their neighbours' heights (the comb of thin slabs seen 10/18/2026); a fill that could not be joined is reported as such and
not shown. It is shown in teal in the Result view and saved as `<name>_blockout.stl`.

**History.** `jobs\<case>\case.json` is the recipe of a case (scans by relative path, settings, brush fixes as
`fixedlabels_*.npz`, painted areas, review state, when it was sent, the last 400 log lines and the last error); it
is written the moment a case is made or a model / arch is added to it, whenever a run finishes or fails, and when the
case is sent / saved / discarded, and indexed at start-up (folders from before the history existed get one built
from their report files) - so a case survives a restart from its first second, with its log, and a model added
just before a restart is not lost. `/api/history?q=` searches it; `/api/history/<id>/open` brings a case back into the live
list, re-running it from the recipe when its outputs have been thinned. Outputs older than `KEEP_OUTPUT_DAYS` (30;
env `NLO_KEEP_OUTPUT_DAYS`) lose the model / body / Titan-copy files (the Titan pair is a hard link of the model, so
it costs nothing while it exists). Nothing is ever deleted whole.

**Marks.** Two: (1) the patient's initials as J.D (first and last initial with a dot; no W / R since 10/22/2026 - the doctor: "we can tell from the materials and that part is already on the base"), raised 0.35 mm on the buccal surface of a
first molar (right side if present, else second premolar / second molar), each letter on its own tangent plane and
the text shrunk to the flat middle of the crown - it forms into the tray itself, like an aligner maker's mark, with a
recess on the inside that touches nothing; (2) the name and WHITENING / RETAINER engraved 0.4 mm deep on the flat strip
of the base plate inside the arch, when the arch leaves at least 8 mm of room there (skipped otherwise - the result
line says why). Switch off under Settings. The mark on the model can be **put anywhere**, from the **Text** box on
the Result tab (its own chip - not hidden in the base placement): opening it shows a card on the model at once, with
the letters drawn on the card until they are made and as a thin frame with end handles once they are, and the made
letters themselves are drawn in yellow (`<name>_mark.stl`, the letters alone, written by `apply_mark` next to the
model and served as `file/mark`) so the text no longer disappears into the stone. **Place** is Titan's two-point
placement: *Start → end on the model*, click where the text should begin and where it should end - the text is
centred between the two on the surface, reads from the first click to the second (the angle comes from the line between
them in the surface's reading frame) and the letter size is fitted to the span (1.4-4 mm cap); or drag the card onto any
tooth or onto the side wall, turn it (15° steps), size the letters (A- / A+), choose what it says (initials as J.D,
last name, full name), raised or cut in; *Auto* puts it back on the molar. The text is laid along the surface's horizontal tangent at the spot, each letter on its own
tangent plane, upright with the arch as it sits in the mouth (the doctor, 10/22/2026): on an upper the bottom of the
letters faces the biting surfaces - upside down on the model lying on its base, the right way up on the tray in the
mouth; on a lower upright on the model, which lies the way it sits - read from outside holding the arch so; it is kept
within the surface (shrunk to the room on the shorter side, a letter that would hang past the end of a wall is left
out and the log says so). The placement is kept per arch in the scan's own coordinates (`params.mark_by_arch`:
`{raw, angle_deg, cap, text, raised}`; the page sends a spot in the output frame and the server converts it with the
arch's `transform_raw_to_output`), so it follows the arch through base moves and re-runs; the body before the mark is
kept (`*_body_plain.stl`) so moving the mark alone re-finishes that arch's models in seconds (`apply_mark`, in the full
run and in `replace_placement`), while *Auto* needs the teeth and runs the arch again. The report carries where it sits
(`mark`: anchor, normal, reading frame, cap, width, text). A model that is not watertight cannot take the boolean that
joins the letters: it is repaired first (meshfix) and, if that fails too, raised letters are laid on it as separate
pieces (they print) rather than nothing; when there is no text at all the Text box says why (`mark_error`), instead of
an Apply that does nothing. (19 Oct 2026: on the lab PC every meshfix repair had been failing with "No module named
pyvista" - pymeshfix's `.mesh` needs pyvista, which the PC does not have - so a scan whose skirt did not close went out
not watertight, with no text and no base engraving; the repair reads pymeshfix's `points` / `faces` now.)

**New case pop-up.** Each dropped scan is a row with the arch icon the viewer uses (upper / lower, greyed until the arch is known), upper listed first and lower second whatever the order they were dropped in; changing a row's arch moves it and its icon.

**Settings.** The gear at the top right of the page opens a pop-up over the blurred page (10/28/2026; **Save** keeps the settings and closes - so do Esc and a click outside, every change being kept as it is made; compact cards, five across on a lab screen; the two tabs never wrap) with two tabs - *Model settings* (reservoirs, trim lines, base, marks, bulk-drop defaults) and *Office* (learning, the Trimlign / scanner / print folders, PreForm) - where every number has a picture of what it means;
*Apply to this case & re-run* re-makes the open case with the changed settings - only the models the change touches
(a retainer-line change leaves the whitening trays alone), brush fixes and painted areas kept
(reservoir region / depth / distance to the gum / leeway at exposed roots, the two trim lines, interproximal fill (reach, height) / painted block-out wall,
how the line crosses between teeth, rim, floor depth, the cut behind the last molar, levelling, marks,
bulk defaults, learning, the office folders). Settings are
remembered in the browser; *Back to defaults* resets them. The whitening tray and the retainer have their own trim
line and reservoir settings, applied on top of the model type.

**Floor and skirt.** The model floor is 3 mm below the trim line's lowest point, unless that point is a stray dip
(flap, pocket): then the floor follows the 10th percentile and the dip is lifted to 0.8 mm above the floor, so one bad
point cannot make the whole model 10 mm taller. **No shelves (19 Oct 2026):** the body used to be cut at the horseshoe
outline, 3 mm beyond the trim line seen from above, and wherever the scan stopped short of it a nearly flat "gingiva
shelf" filled the gap - but the scanned gum below the line runs almost straight down (measured on one upper: its edge
~1 mm out from the line and 4-5 mm below it), so every scan that stopped above the floor got a ledge round the
model. Now the walls stand under the scan's own edge (`hug_region` in `solid.py`): the edge seen from above, pulled in
0.5 mm so the cut runs through scanned gum rather than along its ragged rim, notches under 3 mm closed and corners
rounded (1.5 mm), inside the outline. The walls drop straight to the floor under the scanned gum, as in Titan's
models. Round the trim line (the line's region plus `hug_rim`, 0.5 mm, seen from above) **and every tooth** (all
tooth points on a 0.4 mm grid, plus the same rim; block-out fills and the like the same way, `solid.footprint`) the
scan is kept as scanned
with its own edge dropped straight down: the cut is the walls' region together with the line's, and the skirt is made
only inside the walls, so the line is never cut and nothing is filled in under it where the gum runs straight down or
under (one cut - an earlier try that cut twice and joined the pieces left zero-thickness slivers where both copies of
the scan met). In the notches the rounding closed, the skirt falls steeply from the scan's edge (`HUG_SKIRT_SLOPE`,
2 mm down per mm out): a bevel to the floor, never a ledge. `hug_walls=False` puts the old outline cut back; the report's `walls` gives the floor
area against the outline's. Checked on ten scans (uppers and lowers, PLY and STL exports, one from an iTero, retainer
and whitening lines) and a mouthguard: the flat area low on the model's sides went from 110-455 mm² (5 on the iTero
scan, which already reached the floor) to 1-16 (what is left is the patient's own anatomy, like the buccal shelf), the
trim line untouched (the same distance to the model at every point), every body one watertight piece with no
non-manifold edges (the old cut's bodies, saved and read back, had 100-300 from zero-thickness slivers the shelf union
left; the pipeline's clean-up removed them later). The newly bared base plate is all inside the arch, where the plate
always shows. **The teeth are in the kept region (19 Oct 2026, evening):** the first version kept only the line's
region and cut the rest with vertical walls - but a proclined crown leans 1-3 mm out past its own gum line seen
from above, so the walls shaved the front of it flat (a patient's upper centrals, on a mouthguard; on 9 of the 10
scans some tooth points were cut). With every tooth's outline in the kept region no tooth point is cut on any of the
ten scans or the mouthguard (that guard: 0 of 39,508), except what an earlier step trims on two scans (the same
with the old outline cut). Models made with the first version (19 Oct, after the update that removed the shelves)
should be made again.

**NLO Cases link** (`app/tracker.py`, 19 Oct 2026). NLO Cases keeps every case sealed with its office key, which this
PC never has, so the flow is: this app makes a P-256 key pair once (`jobs/tracker.dat`, DPAPI-protected on Windows,
`PLAIN:` elsewhere for the tests), signs in to NLO Cases' Firebase project over HTTPS with the lab PC's robot login
from the setup code (`NLOLAB1.` + base64 JSON `{p, k, e, w}` - the same code the NLO Lab Bridge takes; `parse_code`
refuses anything else), publishes its public key to `labqkeys/<login uid>` (again every 6 h, a fresh `at`), and reads
the `labq` collection every minute: one document per waiting case, `{kid, epk, iv, ct, at}`, written by NLO Cases with
each save of a retainer-flow case at *To make* and deleted when the case moves on. The box is NLO Cases' own
(`Crypto.sealTo` / `openFrom`): ECDH P-256 with an ephemeral key → HKDF-SHA256 (32 zero-byte salt, info = the box's
label `labq:<case id>`) → AES-256-GCM with the label as AAD; `cryptography` does the same here (cross-checked both ways
against WebCrypto). Items sealed to another `kid` (an earlier link of this PC) are counted as skipped and left alone -
NLO Cases re-seals them on its next save. The opened queue is cached in `jobs/tracker_queue.json`; `/api/queue` gives
it with what this PC has done about each case (the live job started from it: `here`), `/api/tracker` the link's state,
`/api/tracker/link` (the code) / `unlink` / `refresh`. On **Send**, a case that came from NLO Cases
(`params.tracker_case`, set by the queue click or by the `?case=` URL from NLO Cases' *Make models*) gets a sealed note
in NLO Cases' inbox - `{bt:1, v:1, case, patient, models, at, pc, how}` sealed to the office inbox key read from
`meta/inbox`, under an id `m` + 40 hex like the lab bridge's - and the case is hidden from the queue here at once
(`sent`); NLO Cases notes the models on the case (`btModels`), moves a case still at *To make* (`print`) to
*Printing* when its flow has that stage, logs `{a:'bt', models, how, from, to}`, and deletes the queue item. `how` is
`orthofactory` (Send, Send again) or `printer` (Open in PreForm, print files); `_tell_tracker` sends one note per `how`
per case (`job.tracker_told_how`). A case not started from the queue is tied to it on creation and again before the
note (`_match_tracker`): the queue item whose normalised patient name equals the case's, else one with the same last
name, the whole name at `SequenceMatcher` ratio ≥ 0.85, an overlapping arch and model kind - only when exactly one fits
(the kind breaks a tie between two cases of the same patient). Tested end to end against the Firestore emulator in
`nlo-cases-src/test/traymaker_match.mjs`. The queue never carries
anything clinical: patient, chart #, arches, tray kinds, remake / scan on file, dates, who's on it. The rules on NLO
Cases' side (19 Oct 2026): the robot may read `labq` / `labqkeys`, write its own key entry and add inbox items, nothing
else; staff write and delete queue items. `cryptography` is in `requirements.txt` for it.

**Scanner exports.** Open-shell or closed-shell (iTero "with base", 3Shape solid) STLs both work: a large flat floor is
detected and removed before orientation, the skirt reads as gum. The scanner's own **fill-ins** are left out too
(`strip_reconstructed`): where the scanner saw nothing - under the lip, the floor of the vestibule, behind the last
molar - its software fills the gap with large flat triangles (an iTero export carries 1,500-4,000 mm² of them; a
scanned surface has triangles of 0.02-0.3 mm², these are 1-300 mm² each). Left in, such a patch reaching the floor
became part of the model: a flat ledge sticking out at the base where the gum should end ("the extra pieces where an
area is reconstructed"). Faces over 0.6 mm² are removed, never more than 8 % of the surface (a coarse mesh all over is
a decimated scan, left alone); the log says how much went, and the model's skirt takes over where the real surface
ends. Scans over 200k faces are decimated first.
**Export PLY when the scanner offers it** (AlliedStar, iTero, Medit, 3Shape): a PLY carries a colour per vertex and the
app uses it (`bleachtray/colour.py`). No fixed colour rule - every scanner, light and mouth differs - instead each scan
teaches its own: the vertices the shape model is sure about (tooth core, gum well away from the teeth) train a small
colour classifier for that scan, which then votes with the shape model in a 3 mm band along the gum line and can veto a
patch of gum the shape model took for a tooth (a bit of palate, a flap). Colour whose held-out agreement with the shape
model is under 93 % is ignored. On 8 AlliedStar / iTero arches: 1-3k vertices re-decided per arch, the gum line hugging
the teeth where it dipped into the papillae before, two false "teeth" on the palate and the facial gum gone. PLYs are
read with the app's own one-pass reader (`mesh_utils.read_ply`; a texture the file points at is ignored - iTero writes
both and the general loader ran out of memory unwrapping it); the colour rides along the cleaning as
`mesh.metadata["rgb"]`, shows under the labels in the Segmentation view, survives a Cut away (the cut file is a PLY)
and is kept in the training folder for the retraining.

**Validation.** One upper vs Titan: gum line within 0.17 mm median / 0.25 mm p90 of Titan's tooth boundaries,
95 % per-tooth agreement, base placement within 0.35 mm / 2°. First order accepted by OrthoFactory's simulator
on 10/15/2026 (order 10 59 21).

**Command line.** `python run_watch.py --inbox <folder> --titan <OrthoFactory input folder>` (settings remembered in
`watch_config.json`); `python run_app.py [--lan]` (`NLO_WORKERS=2` processes two cases at once on a strong PC);
`python tools/import_base.py <Titan folder or export .stl>`.

**Checking the app.** `python tools/sweep.py <folder of scans> [--out DIR] [--thumbs]` runs every scan the way the
app does (whitening tray + retainer, the page's default settings) and checks each result mechanically: ran without
error, body watertight, base joined, trim line long enough for a full arch, plausible tooth count and volume, mark
and base engraving present (or the reason given), no pipeline warnings, every output file written; `sweep.md` /
`sweep.json` hold the table, `--thumbs` a contact sheet of facial views with the trim line. Run it on the scans at
hand before a change that touches the pipeline; the output folder is outside the repo (patient scans never leave
the machine). A lesson folder (`training\<Last, First - date>`) never has a different scan of the same arch written
over the one it holds: a case that lands on a folder already holding another scan goes to `... (2)`.

**Retraining.** `python tools/make_ground_truth.py <raw scan> <Titan '- 0 -' export> <out.npz>` per arch (stage-1 exports
work too: moved/missing teeth are marked 'ignore'), then `python tools/train_eval.py cases.json` (leave-one-case-out
scores, then the final model to `assets/models.joblib`). Current model: 8 arches from 5 patients; held-out tooth/gum F1
0.96–0.99 per patient.

**Audit fixes (20 Oct 2026).** A full audit (20 scans of every kind, every endpoint and brush against the running
app, the page in a browser, five code reviews) led to these behaviour changes:
- **Apply & re-run sends only the strokes.** A case keeps its own settings, placement and mark; settings reach an open
  case only through Settings → *Apply to this case*. Strokes sent while the case is waiting or being made are refused
  with a message (409) and stay on screen; the button shows *Applying…*. Clicking a Past case, a To-make row or a
  Recent-scans row no longer detaches the open case (it made every later Apply do nothing).
- **New cases** start on the automatic placement and mark (the page's maps of the case on screen are ignored); the NLO
  Cases case picked in the queue ties a new case only when it is that patient's (`_tracker_item_fits`), a re-run never
  changes the tie, and a near name needs a first name of 5+ letters (short ones must match exactly).
- **Names from file names** (`watch.parse_name`, the page's `nameOf`): every word before the scanner's date - the last
  word is the last name (with a particle before it: De La Cruz), the rest the first name, middle initial included; any
  alphabet. The arch is read only from a word of its own (a patient called Flowers is not a lower). `tools/test_names.py`.
- **Restarts:** a case that was waiting or being made when the app stopped is made again on start-up (twice at most,
  `restarts` in case.json); case.json is written to a temp file and swapped in; Take off / Not a bracket strokes, the
  file before a cut and what NLO Cases was told are kept with the case.
- **Drop folder:** its models carry the patient's name; it takes turns with the page's cases (`watch.RUN_SLOTS`, the
  same slots as `NLO_WORKERS`); a failed write to its log on the share never stops it; each failure gets its own folder.
- **PreForm** is the only program the PreForm setting accepts or starts; Open in PreForm and the print files always copy
  the current models (and base) first.
- **Learning:** a run flag older than 5 hours is treated as an interrupted run (one killed run used to switch learning
  off for good).
- **Mouthguards:** a failed line or bracket band shows a red warning; the base carries no name (the guard covers the
  strip) and the log says so.
- **Version:** Settings → Office shows the build (`/api/version`: a hash of the program files and the date of the newest).
  The updater prints the same figure when it finishes ("App version now: ..."), so a half-written update shows at
  once. `update.ps1` itself is not in the hash: on the lab PC a .ps1 cannot be written, so it is never in the folder -
  with it counted, the figure there never matched the release note (10/21/2026).
- **Patient names never go in the repo:** the shipped model's `trained_on` holds `baseNN` / `lessonNN` only; README,
  comments and tests use made-up names.

**Layout.**
```
bleachtray/   pipeline: orient, features, segment, reservoir, solid, orderfolder, watch, pipeline
app/          FastAPI server + single-page UI (three.js vendored, works offline)
assets/       models.joblib (committed); trimlign_base_* (imported locally by install.bat, not committed)
tools/        import_base, rebuild_base, ground truth, train/eval, verification
samples/      training scans + labels (local only, never committed)
```
