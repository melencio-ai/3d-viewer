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
