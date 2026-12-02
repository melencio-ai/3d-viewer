# Meshroom — 3D Viewer

Local-first browser workspace for inspecting 3D files. Models stay on your device; no account, upload server, or database.

## Run on Windows (PowerShell)

Requires Git and Node.js 20.19+ (Node 22 LTS recommended).

```powershell
git clone https://github.com/melencio-ai/3d-viewer.git
cd 3d-viewer
npm.cmd install
npm.cmd run dev -- --open
```

Open http://127.0.0.1:5173/ if the browser does not open automatically. Stop with Ctrl+C.

```powershell
npm.cmd run check
npm.cmd run build
npm.cmd run preview
```

## Formats
- GLB and glTF 2.0 (include related BIN and image files)
- OBJ (optionally MTL and related textures)
- STL (ASCII or binary)
- PLY (mesh or point cloud)
- FBX, 3MF, and COLLADA (DAE)

Drag multiple files into the window or choose a folder to preserve relative paths. Select a model in the left panel. The viewer auto-fits imported geometry and reports original bounds in model units. Rotate with left drag, zoom with the wheel, and pan with right drag. Inspect solid, wireframe and clay modes, choose camera presets, toggle orthographic view/grid/auto-rotation, play supported model animations, and save a PNG.

## Limitations
Requires WebGL 2.0 and hardware/browser support. Proprietary CAD formats (STEP, IGES, native Blender, DWG) and Draco/KTX2-compressed glTF are not supported in this release. Export them to GLB/STL/OBJ first. Loader compatibility depends on the file's version and features. There is no model editing, conversion or persistence across reloads. External remote model assets are blocked; choose local companion files together. npm installation requires internet; subsequent local use does not require remote model uploads.

Built with Three.js and Vite. The development server is bound to loopback.

## Home Office asset library

The Home Office library button reads the bundled models from `public/home-office/catalog.json`. The office package includes 35 individual GLB files, nine refined originals, and updated cutaway and enclosed scenes. Once the package has been installed, clicking **Home Office library** opens the assembled cutaway and lists every model. Select a model to inspect it independently.

For the initial installation, extract the provided `home-office-github-update.zip` at the repository root (not inside an additional folder). This creates `public/home-office/`. Verify that `public/home-office/catalog.json` exists. Commit that folder to keep the binary assets in GitHub. If the package is already committed, `git pull origin main` is sufficient.

All assets are served locally by Vite. The cutaway uses the original room placement coordinates. The remaining 26 furniture and architecture assets are the original basic models; only the first nine have been refined.

## Office material and rendering correction

If you installed the complete 35-asset library before this update, stop Vite and run:

```powershell
cd "$HOME\3d-viewer"
git pull origin main
npm.cmd run repair:office
npm.cmd run dev -- --open
```

The repair corrects the specific textured base-color multiplier of 1/255 (all four components) to 1.0. It preserves all GLB binary chunks and geometry, updates catalog sizes and SHA-256 hashes, and is safe to repeat. The library also repairs matching legacy materials at load time, so it works without modifying files. Other imported models are not altered. To persist corrected binaries in your GitHub project, run `git add public/home-office`, commit and push. If an earlier partial asset extraction causes a checksum error, re-extract the complete original ZIP before repairing. This app does not require an external environment map or texture server.

The renderer includes procedural environment reflections, soft shadow maps, daylight/evening/studio presets, adjustable exposure and lighting, and a procedural outdoor window backdrop. Office scenes hide the grid and axes by default; asset previews restore your earlier settings. Use **Walk** on an assembled office for first-person navigation (WASD/arrow keys, drag to look, Esc to exit); movement is bounded to the room, but does not collide with furniture. **Full** toggles fullscreen. Small hardware is excluded from shadow casting for performance. The window view is a stylized, local texture rather than a photoreal outdoor scene. Rendering has not been browser-tested in the development environment; WebGL 2 and adequate graphics memory are required.

### Canvas fullscreen

Use the expand icon at the upper-right of the viewport, beside Solid / Wireframe / Clay, or press **Shift+F**. The canvas fills the display while the viewport controls stay available. Click the collapse icon or press Esc to restore the workspace. If native fullscreen is not available, Meshroom maximizes the canvas within the browser window instead. The selected model and current camera position are retained.
