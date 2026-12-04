# FusionWeb — User Manual for Complete Beginners

FusionWeb is a 3D design program that runs in your web browser. You can draw 2D shapes, turn them into 3D parts, make them look realistic, create engineering drawings (PDF), test how strong a part is, preview CNC machining, and animate an exploded view of an assembly.

You do **not** need any CAD experience to follow this guide.

---

## 1. Starting the app

1. Install [Node.js](https://nodejs.org) (version 18 or newer) if you don't have it.
2. Open a terminal in the `fusion-web` folder and run:

   ```bash
   npm install      # only needed the first time
   npm run dev
   ```
3. Open the address it prints (normally <http://127.0.0.1:5173/>) in Chrome, Edge, Firefox or Safari.

When it loads you will see a ready-made **90° aluminium L-bracket**. That's the example part. Play with it freely — you can always bring it back with **File ▸ Load Example Bracket**.

> Tip: use a computer with a normal graphics card. A mouse with a wheel makes 3D much easier than a trackpad.

---

## 2. A quick tour of the screen

| Area | Where | What it does |
|---|---|---|
| **Top bar** | very top | File menu, Save, Undo/Redo, and the **workspace switcher** (top-right, e.g. "DESIGN ▾") |
| **Ribbon** | below the top bar | The tool buttons. It changes depending on the workspace you are in |
| **Browser** | left | A tree of everything in your design: bodies, sketches, components, origin planes. The eye icon shows/hides items |
| **Viewport** | centre | The 3D view where you see and click on your part |
| **Properties panel** | right | Information about the selected body (volume, mass, material) and your parameters. In other workspaces it holds that workspace's settings |
| **Timeline** | bottom | A history of every step you took to make the part, left to right |
| **ViewCube** | top-right of viewport | A little cube. Click its faces/edges/corners to look from that direction. The house icon returns to the default view |
| **Navigation bar** | bottom-centre of viewport | Orbit, Pan, Zoom, Fit, display style, grid and snap |

### Moving around in 3D

| To… | Do this |
|---|---|
| Rotate (orbit) | Drag with the **left** mouse button |
| Pan | Drag with the **right** or **middle** mouse button |
| Zoom | Mouse wheel (zooms toward the cursor) |
| Look from the front/top/etc. | Click that face on the ViewCube |
| Go back to the default view | Click the **house** icon, or the **Fit** button on the navigation bar |
| Switch perspective ↔ orthographic | Click the **Perspective ▾** label under the ViewCube |

Open the **Display Settings** button (stack icon) in the navigation bar to choose *Shaded*, *Shaded with Visible Edges*, *Shaded with Hidden Edges* or *Wireframe*. The grid button toggles the grid and **Snap to Grid**.

### Keyboard shortcuts

| Key | Action |
|---|---|
| `S` | Create Sketch |
| `E` | Extrude |
| `F` | Fillet |
| `H` | Hole |
| `M` | Measure on/off |
| `Enter` | Confirm a dialog (OK) |
| `Esc` | Cancel the current dialog/tool |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` (or `Ctrl+Y`) | Redo |
| `Delete` | Delete the selected sketch item |

---

## 3. Words you should know

- **Sketch** – a flat 2D drawing (lines, circles…) placed on a plane. Almost every 3D part starts from a sketch.
- **Profile** – a *closed* shape in a sketch (for example a rectangle). Only closed shapes can be turned into solids.
- **Extrude** – push/pull a profile into 3D, like squeezing toothpaste out of a shape.
- **Body** – a solid 3D object.
- **Feature** – one step in building a part (a sketch, an extrude, a fillet, a hole…).
- **Timeline** – the ordered list of features. Change an early step and everything after it is recalculated.
- **Parameter** – a named number (e.g. `Height = 12`). Change it once and the model updates.
- **Fillet** – rounds an edge. **Chamfer** – cuts an edge at an angle.
- **Plane** – a flat, invisible sheet you draw on. The three blue/green/red squares at the origin are the **XY, XZ and YZ** planes.

---

## 4. Your first part — a drilled block (step by step)

This takes about five minutes and teaches the core workflow.

### Step 1 – Start a new design
**File ▸ New Design.** The screen is empty.

### Step 2 – Draw a rectangle
1. In the **SOLID** tab, click **Create Sketch** (or press `S`).
2. The viewport shows a banner: *"Select a plane or planar face to sketch on."* Click the **blue XY plane**.
3. The view turns to look straight at the sketch and the ribbon switches to **SKETCH** tools.
4. Click **Rectangle**. Click once for the first corner, then once more for the opposite corner. (Snap-to-grid makes points land on neat values.)

### Step 3 – Give it exact sizes
1. Click **Sketch Dimension**.
2. Click one side of the rectangle. A box appears asking for the value. Type `40` and press **Enter**.
3. Click the neighbouring side, type `25`, press **Enter**.

Dimension labels appear on the sketch. Sketches with a filled "●" next to their name in the Browser are fully defined.

### Step 4 – Finish the sketch
Click the green **Finish Sketch** button on the right of the ribbon. The view returns to 3D.

### Step 5 – Extrude to make a solid
1. Click **Extrude** (or press `E`). A panel opens in the top-left of the viewport and you see a live preview.
2. Check that **Profile** shows your sketch.
3. Set **Distance** to `10`.
4. Click **OK** (or press Enter).

You now have a 3D block, and a new icon appears in the Timeline.

### Step 6 – Round the corners (Fillet)
1. Click **Fillet** (in the **MODIFY** group, or press `F`).
2. In the panel click **Select**, then click the four vertical edges of the block (they highlight). Click an edge again to deselect it. Press **Enter** once to finish picking.
3. Set **Radius** to `3` and click **OK**.

### Step 7 – Drill a hole
1. Click **Hole** (or press `H`).
2. Set **Diameter** `6`, **Extent** *Blind*, **Depth** `6`.
3. Click **Pick on face**, then click the **top face** of the block where you want the hole. You can click several times to place several holes. Press **Enter** to stop picking.
4. Click **OK**.

### Step 8 – Make it metal
Right-click the block ▸ **Appearance…** and click **Brushed Aluminum** (or any other material).

### Step 9 – Check its mass
Click the block. The right-hand **Properties** panel shows volume, mass and size. Change the **Material** dropdown to see the mass change.

### Step 10 – Save your work
Click the **Save** (disk) icon. A `.fusionweb.json` file is downloaded. Reopen it later with **File ▸ Open JSON Project…**.

Congratulations — you've modelled a part.

---

## 5. DESIGN workspace in detail

The ribbon has these tabs: **SOLID, SURFACE, SHEET METAL, MESH, UTILITIES**.

### 5.1 Sketching

Click **Create Sketch**, then click an origin plane **or a flat face of a body** to draw on it.

**Create tools**
| Tool | How to use it |
|---|---|
| Line | Click the start, click each next point. Press `Esc`, `Enter` or double-click to stop the chain. Clicking back on the start point closes the shape |
| Rectangle / Center Rect | Click two corners / click the centre then a corner |
| Circle | Click the centre, then a point on the edge |
| 3-Pt Arc | Click start, end, then a point the arc passes through |
| Polygon | Click the centre, then a corner. Set the number of sides in the box at the top of the ribbon ("Polygon sides") |
| Spline | Click several points, then press `Enter` or double-click |
| Fillet | Click a corner point, type a radius |

**Modify tools**
- **Select** – click to select; hold `Shift` to select several. **Drag a point** to move it (the sketch solver keeps your constraints).
- **Trim** – click the part of a line you want to remove (it is cut at the nearest crossings).
- **Offset** – click an item, enter a distance (positive = outward).
- **Mirror** – first select the items (Select tool), then choose Mirror and click the line to mirror about.
- **Linear / Circular Pattern** – select items first, then click the tool and type the numbers.
- **Construction** – turns the selected lines into helper lines that don't form part of the profile.
- **Delete** – removes whatever is selected.

**Constraints** (select items first, then click the button)
Horizontal, Vertical, Coincident (two points), Equal, Parallel, Perpendicular and Fix. They tell the sketch how its parts must relate to each other.

**Sketch Dimension**
- Click a line → its length.
- Click a circle → its diameter; click an arc → its radius.
- Click two points → the distance between them.
- Hold `Shift` and click two lines → the angle between them.

Dimensions can be **expressions**, e.g. `LegWidth/2` — see Section 5.5. Click an existing dimension label to edit it.

> **If the sketch turns red-flagged / the solver complains**, you probably added a dimension or constraint that conflicts with another one. Press `Ctrl+Z` to undo it.

### 5.2 Create (3D)

| Tool | What it does |
|---|---|
| **Extrude** | Pushes a sketch profile into 3D. Options: *One Side / Two Sides / Symmetric*, distance, **taper angle**, and an **Operation** (see below) |
| **Revolve** | Spins a profile around an axis (sketch X or Y) to make round parts. Draw the profile on one side of the axis |
| **Sweep** | Moves a profile along a path. You need two sketches: a closed profile and an open path |
| **Loft** | Blends smoothly between two or more profile sketches |
| **Hole** | Simple, counterbore or countersink; blind or through-all; pick positions on a face |
| **Box / Cylinder / Sphere / Torus / Pipe** | Ready-made shapes — choose size and position |
| **Emboss Text** | Raised or cut text (simple stroke font) |

**Operation** (appears in many dialogs):
- **Join** – merge with an existing body
- **Cut** – subtract from an existing body
- **Intersect** – keep only the overlap
- **New Body** – make a separate body

### 5.3 Modify

- **Press Pull** – select a flat face, then click Press Pull (or right-click ▸ Press Pull) and enter a distance to push or pull it.
- **Fillet** – rounds edges (constant radius).
- **Chamfer** – *Equal distance*, *Two distances* or *Distance and angle*.
- **Shell** – hollows a body. Pick the face(s) to leave open and a wall thickness. (This can take a few seconds.)
- **Draft** – tilts selected flat faces by an angle relative to a pull direction (useful for moulded parts).
- **Scale** – make a body bigger or smaller.
- **Combine** – join/cut/intersect one body with others.
- **Split Body** – cut a body in two with a plane.
- **Move/Copy** – move and rotate a body, optionally leaving a copy.

**Pattern group:** *Rectangular Pattern*, *Circular Pattern* (repeat a body), and *Mirror* (reflect across a plane).
**Construct group:** *Offset Plane*, *Plane at Angle*, *Midplane*, and *Axis* (pick a cylinder face to put an axis through it). Your new planes then appear when you choose where to sketch.

**SURFACE tab** – Surface Extrude, Patch, Thicken (turn a surface into a solid).
**SHEET METAL tab** – *Flange / Bend* builds a plate with a bent flange; *Unfold / Flat Pattern* shows the flat cut-out length.
**MESH tab** – mesh statistics and STL/OBJ export.

### 5.4 The Timeline (design history)

Every step is a small icon at the bottom, oldest on the left.

- **Click an icon** to roll the model back to that step. The blue marker shows where you are. Use the arrow buttons to step through.
- **Double-click an icon** to edit that feature's numbers. Everything after it updates automatically.
- **Right-click an icon** for: *Edit Feature, Roll Here, Suppress* (temporarily switch a step off), *Rename*, *Delete*.
- A **red warning triangle** on an icon means that step failed (hover over it to read why).
- New features are inserted at the blue marker, so move the marker to the end (the "⏭" button) before adding new things.

### 5.5 Parameters (the "fx" variables)

Parameters let you drive the model with named numbers.

1. Click **Change Parameters** (in the **INSPECT** group, or *Edit parameters (fx)…* in the Properties panel).
2. Click **Add parameter**, give it a name (letters/digits/underscore, e.g. `Width`) and a value or formula (e.g. `Width*2 + 5`).
3. Use the name wherever you would type a number — in extrude distances, hole diameters, sketch dimensions…

Formulas understand `+ − × ÷ ^ %`, brackets, `sin cos tan sqrt abs min max pi`, and units like `25mm`, `1in`. Change a parameter and the whole model is rebuilt.

Try it: load the example bracket, open **Change Parameters**, change **LegA** from 40 to 55 and watch the bracket get longer.

### 5.6 Inspect

- **Measure** (`M`) – click two points or corners. You get the distance and the X/Y/Z differences. Selecting faces also shows face area and angle between faces; body mass/volume/area are shown too. Press `Esc` to leave.
- **Section Analysis** – cuts the model with a plane so you can look inside. Pick X, Y or Z, drag the slider, and read the cross-section area.
- **Properties panel** – click a face or edge to see its type, area, diameter or length.

### 5.7 Assemble

- **New Component** – wraps the selected body in a component (a named part).
- **Rigid / Revolute / Slider Joint** – adds a joint marker between components (shown in the Browser). These describe how parts connect; they are visual markers, not a motion simulation.

### 5.8 Right-click menu and Browser

- Right-click a body/face/edge: **Press Pull, Extrude, Fillet, Chamfer, Hole, Shell, Create Sketch, Appearance, Isolate, Hide**.
- **Isolate** shows only that body; choose it again ("Show All") to bring the rest back.
- In the **Browser**, click the eye icon to hide/show items, double-click a sketch to edit it, double-click a body name to rename it, and use **Document Settings** to switch units between millimetres and inches. **Named Views** saves camera positions (click **+**).

---

## 6. RENDER workspace — make it look real

Choose **RENDER** from the workspace dropdown.

1. **Appearance Library** (right panel): click a material (brushed aluminium, anodized red/black/blue, chrome, stainless steel, brass, copper, titanium, ABS plastic, carbon fibre, acrylic). It applies to the selected body, or all bodies if none is selected.
2. **Scene Settings:**
   - Environment: *Studio, Machine Shop, Soft Light, Dark Room*
   - **Brightness**, **Focal length**, **Ground plane reflections**, **Bloom** (glow on highlights), **Depth of field** (blurred background) and ground colour.
3. **Capture:** click **In-Canvas Render** (or the **1× / 2× / 4×** buttons — bigger = sharper and slower). The grid and tool overlays are hidden while capturing.
4. Download with **PNG** or **JPG**.

Your last render is also embedded in the PDF report page (see Drawing).

---

## 7. DRAWING workspace — engineering drawings & PDF

Choose **DRAWING**. You see an A4 sheet with views of your part already laid out.

- **Create View** group: *Base (front), Top, Right, Bottom, Isometric, Section View, Detail View, Auto Layout.*
  - **Section View** asks for an axis and offset, e.g. `y, 7.5` = cut at y = 7.5 mm.
  - **Detail View** asks for `dx, dy, radius, zoom` to magnify a small area.
- **Annotate** group: toggle **Auto Dimensions**, **Centerlines** and **Hidden Lines**; add a **Linear Dim** (click two points), **Leader Note**, **Surface Finish** symbol, or **GD&T Frame** (type segments separated by `|`).
- **Sheet** group: **A4 / A3**, and **Projection** (3rd or 1st angle).
- **Drag any view** on the sheet to move it.
- In the right panel, edit the **Title Block**: part name, designer, company, material, date, revision. Leave *Mass* and *Scale text* empty to have them filled in automatically.
- Click **Export PDF** (ribbon or right panel). You get a vector PDF; optionally an extra **design report page** (mass, parameters, feature list, last render). Use the two checkboxes under *PDF Export* to include these.

---

## 8. SIMULATION workspace — will it break?

A simple **static stress** test: fix one face, push on another, see where the metal is stressed.

1. Choose **SIMULATION**. The example bracket already has a setup (blue face = fixed, red face = loaded).
2. To make your own: click **Fixed Constraint**, then click the face(s) that are held in place (press `Esc` when done). Click **Force Load**, click the face being pushed, and type the force as three numbers **Fx, Fy, Fz in newtons** (e.g. `-500, 0, 0`).
3. Pick the **Material** and the **Mesh** quality (finer = slower but better).
4. Click **Solve**.
5. Read the results panel:
   - **Max von Mises** stress (MPa) and **Max displacement** (mm)
   - **Safety factor** = material yield strength ÷ max stress. Roughly: **below 1.5 = risky (red), 1.5–2.5 = caution (amber), above 2.5 = comfortable (green).**
   - The colour bar: blue = low stress, red = high stress.
   - Use **Show deformation** and the **Exaggeration** slider to see how the part bends.

> ⚠ This is a fast, approximate preview. Don't use it to certify real-world safety.

Any change to the model clears old results — just solve again.

---

## 9. MANUFACTURE workspace — CNC milling preview

1. Choose **MANUFACTURE**. A transparent orange box is the raw **stock** around your part.
2. In the right panel set **Stock margin**, **Stock above part**, **Safe Z**, and the **Post processor** (*Fanuc* or *GRBL*, the common machine controllers).
3. Check the **Tool Library** (diameters can be edited) and the **Operations** list:
   - **2D Pocket** – clears material around the part
   - **2D Contour** – cuts around the outline
   - **Drilling** – drills the holes it finds. Holes on the underside need the **Bottom setup (flip)**.
   - Add more with the ribbon buttons; each has feed, plunge, RPM and stepdown settings.
4. Click **Generate** (ribbon) or **Generate Toolpaths**. Coloured lines show the paths (blue = cutting, yellow = plunging, red = rapid moves).
5. Click **Simulate** / the **play** button to watch a virtual end-mill travel along the paths. Drag the slider to scrub; change **Speed**.
6. The panel shows total length and an estimated machining time, plus any warnings.
7. Click **Post Process (.nc)** / **Download .nc** to save the G-code file.

> ⚠ These toolpaths are a learning/preview tool. Never run generated G-code on a real machine without checking it in proper CAM software.

---

## 10. ANIMATION workspace — exploded view

1. For something to explode you need **several components**. Use **File ▸ Load Example Assembly** (bracket + plate + two screws).
2. Choose **ANIMATION**.
3. Click **Auto Explode** to fly the parts apart (click again to put them back), or drag the **Explode** slider.
4. In *Components*, pick an explode direction for each part (Auto, ±X, ±Y, ±Z).
5. **Camera movie:** click **Demo Sequence** for an automatic orbit + explode, or make your own: set the explosion and camera, move the red playhead on the timeline to a time, click **Add keyframe** (diamond). Repeat at other times.
6. Press **Play** at the bottom-left. Click on the timeline to scrub; the **loop** button repeats it. Click a diamond to jump to it; select one and press **delete** to remove it.

---

## 11. File menu cheat-sheet

| Menu item | What it does |
|---|---|
| New Design | Starts an empty design |
| Open JSON Project… | Opens a saved `.fusionweb.json` file |
| Load Example Bracket / Assembly / Apple Keyboard / USB Fan | Loads the demo designs (the keyboard is a 78-key compact Magic Keyboard; the USB Mini Fan has a flexible neck, two-blade propeller and Type-A plug) |
| Save Project (JSON) | Downloads your design so you can reopen and keep editing |
| Export STL / OBJ | Mesh files for 3D printing or other software |
| Export STEP-JSON | A human-readable JSON description of the faces, edges and mesh (**not** a real `.step` file) |
| Export PDF Drawing | The drawing sheet (+ optional report page) as a PDF |

**Tip:** Save your project regularly. The app doesn't autosave, and closing the browser tab loses unsaved work.

---

## 12. The example L-bracket explained

The bracket that opens at start-up is built by this timeline:

1. **Sketch1** – an L-shaped outline on the XY plane. Leg A = 40 mm, Leg B = 40 mm, leg width = 15 mm (all driven by parameters).
2. **Extrude1** – 12 mm tall (`Height`).
3. **Chamfer1** – 2 mm × 45° on the outer top edges and the vertical outside corners; the inner L-corner stays sharp.
4. **Hole1 / Hole2** – two blind holes Ø4 × 8 mm deep on the underside, 25 mm from the outer corner and 7.5 mm from the edges.
5. **Material** – Aluminium 6061 (2.70 g/cm³) with a brushed finish.

Double-click any icon in the timeline to see and change its numbers. Look at the example whenever you want to see how a real design is put together.

---

## 13. Troubleshooting

| Problem | What to try |
|---|---|
| Screen shows "Initialising geometry kernel…" for a long time | Wait a few seconds; if it never ends, reload the page and check the terminal still shows the dev server running |
| Extrude says the sketch has no closed profile | Make sure your lines form a fully closed shape (end points connected). Use the Line tool and click back on the start point |
| A timeline icon has a red triangle | Hover over it to read the error. Usually a feature points at something that no longer exists — edit or delete it |
| Dimension or constraint refuses / sketch conflicts | You over-constrained it. Undo (`Ctrl+Z`) and remove a redundant dimension |
| I can't click what I want | Check which mode you're in: a blue banner at the top of the viewport means the app is waiting for a pick; press `Esc` to cancel it |
| I can't see my part | Click the house icon or the **Fit** button. Check the Browser eye icons aren't hidden, and that **Isolate** isn't on |
| Fillet/Chamfer fails | The size is too big for the edge, or the edges meet awkwardly. Use a smaller value or select fewer edges |
| Shell is slow | It does heavy maths; wait a few seconds or use a smaller thickness / simpler body |
| Simulation says "No mesh nodes found" | Choose a finer **Mesh** setting, or pick a larger face |
| Render looks dark or dull | Try another **Environment**, raise **Brightness**, or add a metal material |
| Everything is slow | Use *Shaded* display mode, close other tabs, avoid very high render scales (4×) |
| Lost work | Reload won't bring it back — save often with the Save button |

---

## 14. Honest limitations

FusionWeb is a learning and prototyping tool built to run in a browser:

- Solids are built with mesh-based boolean operations. Fillets and chamfers are produced by cutting, so extremely complex edge networks may fail.
- Sweep, Loft, Sheet Metal and Surface tools are simplified versions.
- Joints are markers only.
- "STEP-JSON" is not a true STEP file.
- Simulation and CAM results are **previews**, not certified engineering results.

---

## 15. Learn-by-doing exercises

1. **Washer:** two concentric circles in a sketch, extrude 2 mm.
2. **Bolt:** Revolve a profile, or use Cylinder + Cylinder (join) for the head and shank.
3. **Parametric plate:** add parameters `W`, `D`, `T`, build a rectangle with `W` and `D` dimensions, extrude `T`, add four holes, then change the parameters.
4. **Print it:** build a part, then **File ▸ Export STL** and open it in your slicer.
5. **Drawing:** load the example bracket, go to DRAWING, add a *Section View* (`y, 7.5`), then export the PDF.
6. **Stress test:** in SIMULATION, double the force on the bracket and watch the safety factor change.

Happy designing!
