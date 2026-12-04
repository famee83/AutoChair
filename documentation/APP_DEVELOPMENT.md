# FusionWeb Application Development Guide

This document describes the current FusionWeb application for developers who
need to set it up, understand its architecture, extend its features, or validate
changes. It reflects the implementation in this repository; it is not a
promise that every CAD workflow has the precision or compatibility of a
commercial CAD system.

For end-user instructions, see [the beginner's user manual](../USER_MANUAL.md).

## 1. Product overview

FusionWeb is a client-side, browser-based parametric CAD application. It
combines a React interface, a Three.js viewport, a WebAssembly geometry kernel,
and Zustand stores. The main workflow is to create sketches and features,
rebuild a model from its feature history, and use that model in the rendering,
drawing, simulation, manufacturing, and animation workspaces.

The application currently provides:

- Parametric sketches, constraints, expressions, and a feature timeline.
- Solid and surface modeling operations, body and component organization, and
  named views.
- Interactive 3D viewing, selection, measurement, display modes, section
  analysis, and model appearance controls.
- Scene rendering and image capture.
- Drawing sheets with projections, annotations, and PDF export.
- Approximate static finite-element analysis and preview CNC toolpaths/G-code.
- Exploded assembly and camera-keyframe animation.
- Browser file downloads for projects and supported export formats.

The application has no server or database layer in the current source tree.
Project opening and saving are file-based and handled in the browser.

## 2. Technology and runtime

| Area | Implementation |
|---|---|
| UI | React 19, TypeScript, Vite |
| State | Zustand stores |
| 3D scene | Three.js, React Three Fiber, Drei |
| Solid modeling | `manifold-3d` WebAssembly module |
| Visual effects | `postprocessing` and React Three Postprocessing |
| Drawing PDF | `jspdf` |
| Styling | Tailwind CSS 4 through the Vite plugin, with global rules in `src/index.css` |
| Linting | Oxlint |

The CAD coordinate convention sets Z as up in `src/main.tsx`. The modeling
kernel is initialized asynchronously before the main application interface is
rendered. Vite serves the development app and packages the Manifold WebAssembly
asset for the browser.

No Node.js version is pinned by the package manifest. Use a Node.js and npm
version compatible with the installed Vite 8 toolchain.

## 3. Getting started

Run commands from the `fusion-web` directory:

```bash
npm install
npm run dev
```

Open the local URL printed by Vite. The app starts with a parametric L-bracket
example after the geometry kernel is ready.

Useful project scripts:

```bash
npm run build    # TypeScript project build followed by Vite production build
npm run lint     # Oxlint
npm run preview  # Serve the production build locally
```

There is no application test script or application-owned test suite currently
defined in `package.json`. Run the build and lint commands for routine
validation; add focused tests when introducing behavior that can be tested
independently of the browser viewport.

## 4. Repository layout

All application source is under `src/`.

| Path | Responsibility |
|---|---|
| `src/main.tsx` | Browser entry point, global Three.js up-axis convention, application mounting, and development-time `window.__fw` exposure. |
| `src/App.tsx` | Top-level layout, geometry-kernel startup, keyboard shortcuts, workspace view selection, and invalidation of derived simulation/CAM results. |
| `src/components/ui/` | App bar, ribbon, browser tree, timeline, dialogs, properties/right panel, and shared UI. |
| `src/components/viewport/` | 3D viewport, camera controls, model bodies, sketch overlay, view cube, navigation, and viewport overlays. |
| `src/kernel/` | CAD document and feature types, sketch solver, expressions, Manifold kernel setup, mesh analysis, materials, and rebuild pipeline. |
| `src/lib/` | Cross-cutting CAD actions, geometry/selection helpers, file downloads, exporters, sketch interactions, capture bridge, and other utilities. |
| `src/store/` | Zustand stores for the CAD document, UI, simulation, CAM, drawing interaction, and animation. |
| `src/workspaces/animation/` | Animation controls, camera keyframes, and explode actions. |
| `src/workspaces/drawing/` | Drawing sheet and layout engine, annotations, drawing actions, and PDF generation. |
| `src/workspaces/manufacture/` | CAM setup/panels, toolpath generation, scene playback, and post-processing. |
| `src/workspaces/render/` | Render controls and scene capture actions. |
| `src/workspaces/simulation/` | Simulation setup, finite-element calculation, result display, and actions. |
| `USER_MANUAL.md` | End-user product guide and tutorials. |

The application is a Vite project rooted at `fusion-web/`; run npm scripts from
that directory, not the repository's parent directory.

## 5. Application structure and state

### Startup and rendering

1. `src/main.tsx` mounts `App` into the page root and configures Three.js to use
   Z-up coordinates.
2. `App` requests `useDoc.init(wasmUrl)`, which initializes Manifold and builds
   the default example document.
3. While initialization is pending, the UI shows a kernel-loading state.
4. Once ready, the app renders the app bar, ribbon, browser tree, viewport or
   drawing sheet, right panel, timeline/status area, and dialogs.
5. Workspace state chooses which panels and scene are active.

The Manifold WebAssembly module is loaded by `src/App.tsx` using Vite's `?url`
asset import. If kernel initialization fails, the error is written to the
console and the store records an error for the loading screen.

### Stores

- **`useDoc` (`src/store/doc.ts`)** owns the persistent CAD `Doc`, the latest
  `BuildResult`, kernel readiness/errors, feature preview, dirty state, and
  undo/redo history. A committed edit clones the document, applies a mutation,
  rebuilds the model, and records the previous document. History retains up to
  100 entries. `live` updates rebuild without adding an undo entry, for example
  during interaction or previews.
- **`useUI` (`src/store/ui.ts`)** owns transient interaction state: active
  workspace and tab, selection, hover, picking mode, sketch tool, dialogs,
  camera requests, section state, toasts, visibility/isolation, and viewport
  preferences.
- **`useSim`, `useCam`, `useDrawingUI`, and `useAnim`** hold workspace results
  and transient playback/display state. Persistent setup such as loads,
  machining operations, drawings, and keyframes is stored in the CAD `Doc`.

When geometry changes, `App` invalidates cached simulation and CAM results so
they are not presented as if they were calculated for the new model.

### CAD document and rebuild flow

The `Doc` interface in `src/kernel/types.ts` is the serializable model for a
project. It includes:

- Document name, units, parameters, and an ID counter.
- Sketches, ordered features, and a rollback position.
- Body metadata, components, joints, and named views.
- Drawing configuration, simulation setup, CAM setup, animation keyframes,
  and render scene settings.

The modeling flow is:

1. A modeling action updates the document or creates a draft feature.
2. The sketch solver and expression evaluator resolve constrained geometry and
   parameter values.
3. `rebuild` in `src/kernel/features.ts` processes features up to the document's
   rollback position, respecting suppression and feature status.
4. The geometry kernel evaluates solid operations and creates body meshes and
   analysis data.
5. React components render the resulting build and expose feature errors or
   selection metadata.

Feature dialogs use preview state to show a tentative rebuild before applying.
An invalid preview is blocked from being committed by the dialog action.
Feature insertion is tied to the rollback marker, not necessarily the end of
the feature list.

## 6. Modeling capabilities

The feature union in `src/kernel/types.ts` is the authoritative list of
currently modeled feature types. The UI exposes groups of operations including:

- **Sketches:** lines, rectangles, circles, arcs, splines, construction
  geometry, dimensions, and geometric constraints.
- **Create solids:** extrude, revolve, sweep, loft, primitives, text, and holes.
- **Modify solids:** fillet, chamfer, shell, draft, scale, combine, split, move
  or copy, rectangular pattern, circular pattern, and mirror.
- **Construction geometry:** construction planes and axes.
- **Surfaces:** surface extrude, patch, and thicken.
- **Sheet metal:** flange and flat-pattern representations.
- **Assembly organization:** components and rigid, revolute, or slider joint
  records.

Feature operations support boolean modes where applicable: join, cut,
intersect, and new body. Expressions are used for many dimensions and feature
parameters; parameter syntax and constraints are implemented in
`src/kernel/expr.ts` and `src/kernel/solver.ts`.

The application provides example documents in `src/kernel/`, including the
default bracket, an assembly, a keyboard, and a USB fan. These are useful
fixtures for manual exploration and regression checks.

## 7. Workspaces

Workspaces are selected in the app bar and declared in
`src/components/ui/AppBar.tsx`. Workspace-specific view components and actions
are under `src/workspaces/`.

### Design

The primary modeling workspace combines the feature ribbon, sketch tools,
browser tree, 3D viewport, right-side properties, and feature timeline. The
viewport supports orbit/pan/zoom, model selection, named camera views, and
several display modes. The timeline supports rollback and feature editing.

### Render

Render controls configure environment, brightness, reflections, depth of field,
bloom, background, and related scene settings. Capture uses the viewport
capture bridge and can download PNG or JPG images. A completed render may also
be included in a drawing report.

### Drawing

Drawing state is stored in `Doc.drawing`. The drawing engine projects model
bodies into drawing primitives, lays views out on A4 or A3 sheets, and supports
annotations and title-block data. PDF output is produced by `src/workspaces/drawing/pdf.ts`.

### Simulation

Simulation setup stores fixed faces, force loads, resolution, and material.
`runFEA` in `src/workspaces/simulation/fea.ts` calculates a static stress
preview; the panel presents stress, displacement, safety-factor estimates, and
deformation visualization. Results are transient and are discarded when model
geometry changes.

### Manufacture

CAM setup stores stock dimensions, machining side, tools, operations, and
post-processor dialect. `generateCam` creates preview toolpaths and estimates;
`postProcess` emits Fanuc- or GRBL-style G-code for download. The viewport can
animate the resulting toolpath.

### Animation

Animation state stores duration and camera/explode keyframes. Actions provide
automatic explode, reset, demo sequence generation, keyframe capture, and
playback. Component and body explode offsets affect the scene presentation.

## 8. Files, persistence, and exports

Projects are saved as downloaded JSON with a `.fusionweb.json` filename. The
file contains an application marker, a version number, and the serialized CAD
document:

```json
{
  "app": "FusionWeb",
  "version": 1,
  "doc": {}
}
```

Opening accepts either this wrapper or a bare document object and checks for
the expected `features` and `sketches` fields. The current loader does not
perform a full schema migration or compatibility validation. Keep project
format changes backward compatible where practical; if the shape changes,
consider adding explicit version-aware migration before expanding the loader.

Available exports are exposed from the File menu:

| Export | Implementation and notes |
|---|---|
| Project JSON | Editable project state, not an interchange CAD kernel file. |
| Binary STL | Triangle mesh for visible non-surface bodies. |
| OBJ | Triangle mesh geometry for visible non-surface bodies. |
| STEP-JSON | Human-readable JSON containing parameters, features, bodies, mesh, faces, and edges. It is **not** a standards-compliant STEP file. |
| Drawing PDF | Vector drawing output, optionally with a design-report page. |
| Render PNG/JPG | Captured viewport image. |
| CNC `.nc` | Generated post-processed G-code preview in Fanuc or GRBL dialect. |

File downloads and project selection are implemented in `src/lib/files.ts`.
The app does not currently autosave project files or store them on a server.

## 9. Extending the application

### Adding or changing a CAD feature

1. Define or update its discriminated-union shape in `src/kernel/types.ts`.
2. Add its default values and label in `src/lib/actions.ts`.
3. Implement geometry evaluation in the feature rebuild pipeline in
   `src/kernel/features.ts`.
4. Add or update dialog controls and ribbon entry points in
   `src/components/ui/`.
5. Update selection/picking flows if the feature needs faces, edges, points, or
   sketches.
6. Confirm feature status and preview behavior for both valid and invalid
   inputs.
7. Update this guide and the user manual when the behavior is user-visible.

### Adding a workspace behavior

Keep persistent configuration in the relevant `Doc` field and its transient
interaction/results in an appropriate workspace store. Add workspace controls
to the relevant panel and ribbon, and make sure switching workspaces clears or
preserves transient UI state intentionally. If a result depends on model
geometry, invalidate it when that geometry changes.

### Adding an export

Use the existing browser download helpers in `src/lib/files.ts`. Export only
data supported by the source representation, name formats accurately, and
surface failures through the existing notification/error patterns. In
particular, do not label a custom JSON representation as a standards-compliant
CAD exchange format.

## 10. Development conventions

- Keep document mutations in shared actions or stores rather than duplicating
  them across UI components.
- Use `commit(label, fn)` for changes that should be undoable; reserve `live`
  for temporary or continuous updates that should not add history entries.
- Keep CAD-specific types in `src/kernel/types.ts` and use discriminated unions
  to narrow feature behavior.
- Keep viewport-only state out of the serialized document unless it is
  intentionally part of a saved project.
- Prefer existing selection, dialog, notification, file, and geometry helpers.
- Treat preview calculation and permanent commit as separate phases.
- Keep WebAssembly resource lifetime in mind when working with Manifold
  objects; the rebuild implementation uses an arena to clean up temporary
  kernel resources.
- Run `npm run build` and `npm run lint` after code changes. There is no
  repository-owned unit-test command at present.

## 11. Known limitations and safety notes

- This is a browser CAD application for learning and prototyping; geometry
  operations may fail on difficult or highly complex models.
- Sketch solving, surface/sheet-metal operations, and some advanced CAD
  workflows are simplified compared with mature CAD systems.
- Assembly joints are stored and displayed as markers; they are not a full
  kinematic solver.
- Simulation is an approximate static preview, not validated or certified
  engineering analysis. Do not rely on it for safety-critical design decisions.
- CAM paths and generated G-code are previews. Inspect and validate code in
  suitable CAM software and on the target machine before any real machining.
- STEP-JSON is a custom JSON export, not a STEP file.
- Large geometry, high-resolution rendering, and dense simulation meshes can
  increase browser memory and computation time.
- Project files are user-managed downloads; unsaved edits can be lost when the
  page is closed or refreshed.

## 12. Troubleshooting

| Symptom | Checks |
|---|---|
| Kernel initialization does not complete | Check the browser console and Vite output for WebAssembly asset or initialization errors; confirm the development build serves the imported WASM asset. |
| Build reports TypeScript errors | Run `npm run build` and address the first relevant type error; keep feature-union changes consistent with their callers. |
| Feature preview fails | Check the feature's status in the build result, its referenced sketch/body/face, parameter expressions, and whether rollback suppresses required earlier features. |
| Old simulation or toolpath is visible | Confirm geometry changes invalidate `useSim.result` and `useCam.result`; do not reuse derived results across different model geometry. |
| Project will not open | Confirm it is valid JSON and includes either a `doc` object or top-level `features` and `sketches` fields. The loader currently performs only basic shape checks. |
| Drawing or export is blank | Confirm the document has a successful build and visible solid bodies; inspect the relevant workspace engine/action and browser console. |
| Viewport is slow | Try a simpler model or display mode and reduce render capture scale or simulation resolution. |
