# TimberCraft 3D — AI Furniture Studio

An interactive parametric 3D furniture design studio built for woodworkers and custom furniture makers. Users can interact in real-time with an AI agent in natural language to describe and evolve furniture pieces, inspect joinery in 3D, calculate lumber cut lists & board footage, download JSON specifications, and generate read-only client presentation links.

---

## 🌟 Key Features

1. **Natural Language AI Furniture Agent (`src/agent/interpreter.ts`)**
   - Converse in real-time to generate and adapt furniture:
     - *"Let's build a desk"*
     - *"Let's add a set of drawers on the right"*
     - *"Let's make it a little wider"*
     - *"Change the wood to American Black Walnut"*
     - *"Add a center pencil drawer"*
     - *"Make the top 1.5 inches thick"*
     - *"Add a lower shelf"*
   - Intelligent rule-based parser that executes offline instantly with zero latency or API keys.
   - Ready for live LLM hookups (e.g., Gemini API) for arbitrary open-ended creative instructions.

2. **Parametric 3D CAD Viewport (`src/components/Viewport3D.tsx` & `generator.ts`)**
   - Three.js / React Three Fiber interactive viewport.
   - 360° OrbitControls, pan, zoom, ground contact shadows, and measurement grid.
   - **Exploded View Slider**: Smoothly slides drawer boxes, face fronts, aprons, legs, and stretchers outwards to visualize internal joinery and construction.
   - **Live 3D Dimension Callouts**: Dynamic width, height, and depth annotations attached directly in 3D space.
   - Camera view presets: Isometric, Front, Plan (Top), and Side profile.

3. **Woodworking Cut List & Board Foot Calculator (`src/engine/cutlist.ts`)**
   - Automatically computes a comprehensive Bill of Materials (BOM).
   - Generates part dimensions (Thickness × Width × Length), quantities, and subassemblies.
   - Computes Net Board Feet ($BF = \frac{T \times W \times L}{144}$) and rough stock lumber estimates with standard 15% waste allowance.
   - 1-click **Export to CSV** for spreadsheets and cut-list optimizers.

4. **Wood Species & PBR Finishes (`src/engine/materials.ts`)**
   - Procedural, high-resolution wood grain maps for:
     - White Oak (Rift Sawn)
     - American Black Walnut & Rustic Walnut
     - Hard Sugar Maple
     - Black Cherry
     - Eastern White Pine
     - American White Ash
     - Ebonized Black Oak
   - Finish sheen selections: Matte, Satin, Semi-Gloss.

5. **JSON Model Download & Drag-and-Drop Import (`src/utils/export.ts`)**
   - Download `.furniture.json` anytime with the complete parametric specification.
   - Drag-and-drop or upload previously saved JSON files to restore past designs.

6. **Interactive Client Read-Only Sharing (`src/components/ClientView.tsx` & `src/utils/urlState.ts`)**
   - Generate compressed, URL-safe sharing links (`#client=...`) via LZ-string compression with zero external database dependencies.
   - Woodworking clients can open the link to inspect the 3D model, rotate 360°, test different wood finishes, review dimensions, and approve the custom design.

---

## 🚀 Running Locally

```bash
npm install
npm run dev
```

Visit [http://127.0.0.1:5173/](http://127.0.0.1:5173/) in your web browser.
