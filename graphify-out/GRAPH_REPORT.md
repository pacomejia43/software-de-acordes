# Graph Report - D:\mis-acordes  (2026-12-01)

This graph is an initial design snapshot of `docs/superpowers/specs/2026-12-01-mis-acordes-design.md` only. It describes proposed behavior, not implemented code or measured results. Later plans and implementation files are outside this snapshot.

Host agent token usage is not exposed: input/output tokens and monetary cost are unknown. No external inference provider was called.

## Corpus Check
- Corpus is ~2,523 words - fits in a single context window. You may not need a graph.

## Summary
- 64 nodes · 131 edges · 6 communities
- Extraction: 95% EXTRACTED · 5% INFERRED · 1% AMBIGUOUS · INFERRED: 6 edges (avg confidence: 0.85)
- Token cost: unknown input · unknown output

## Community Hubs (Navigation)
- [[_COMMUNITY_Armonía y evaluación musical|Armonía y evaluación musical]]
- [[_COMMUNITY_Herramientas y distribución|Herramientas y distribución]]
- [[_COMMUNITY_Audio y sincronización temporal|Audio y sincronización temporal]]
- [[_COMMUNITY_Persistencia y recuperación|Persistencia y recuperación]]
- [[_COMMUNITY_Producto y arquitectura local|Producto y arquitectura local]]
- [[_COMMUNITY_Whisper y aceleración opcional|Whisper y aceleración opcional]]

## God Nodes (most connected - your core abstractions)
1. `Motor base de acordes Rust` - 14 edges
2. `Mis Acordes` - 11 edges
3. `Transcripción de letra` - 11 edges
4. `Trabajos con etapas independientes` - 9 edges
5. `Validación real offline` - 9 edges
6. `Rust` - 8 edges
7. `Intervalos de acordes` - 8 edges
8. `Documento JSON versionado` - 8 edges
9. `Correcciones manuales` - 7 edges
10. `Copia administrada de fuente` - 7 edges

## Surprising Connections (you probably didn't know these)
- `Mis Acordes` --references--> `Motor base de acordes Rust`  [EXTRACTED]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md → docs/superpowers/specs/2026-12-01-mis-acordes-design.md  _Bridges community 4 → community 0_
- `Mis Acordes` --references--> `Importación local`  [EXTRACTED]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md → docs/superpowers/specs/2026-12-01-mis-acordes-design.md  _Bridges community 4 → community 1_
- `Mis Acordes` --references--> `Transcripción de letra`  [EXTRACTED]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md → docs/superpowers/specs/2026-12-01-mis-acordes-design.md  _Bridges community 4 → community 2_
- `Mis Acordes` --references--> `Documento JSON versionado`  [EXTRACTED]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md → docs/superpowers/specs/2026-12-01-mis-acordes-design.md  _Bridges community 4 → community 3_
- `Importación local` --references--> `Copia administrada de fuente`  [EXTRACTED]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md → docs/superpowers/specs/2026-12-01-mis-acordes-design.md  _Bridges community 1 → community 3_

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Reproducción con pistas independientes** — specs_2026_12_01_mis_acordes_design_playback, specs_2026_12_01_mis_acordes_design_timeline, specs_2026_12_01_mis_acordes_design_lyrics, specs_2026_12_01_mis_acordes_design_chord_intervals, specs_2026_12_01_mis_acordes_design_independent_timelines [EXTRACTED 1.00]
- **Preservación ante reintento y cancelación** — specs_2026_12_01_mis_acordes_design_jobs, specs_2026_12_01_mis_acordes_design_cancellation, specs_2026_12_01_mis_acordes_design_atomic_write, specs_2026_12_01_mis_acordes_design_reanalysis, specs_2026_12_01_mis_acordes_design_manual_edits, specs_2026_12_01_mis_acordes_design_managed_source [EXTRACTED 1.00]
- **Validación real en cada plataforma** — specs_2026_12_01_mis_acordes_design_offline_e2e, specs_2026_12_01_mis_acordes_design_windows, specs_2026_12_01_mis_acordes_design_linux, specs_2026_12_01_mis_acordes_design_macos, specs_2026_12_01_mis_acordes_design_offline [EXTRACTED 1.00]

## Communities (6 total, 0 thin omitted)

### Community 0 - "Armonía y evaluación musical"
Cohesion: 0.22
Nodes (15): Motor base de acordes Rust, Chordino Vamp, Chroma y perfiles de acordes, Contrato reemplazable de motor musical, Estado experimental sin corpus, Decodificador HMM Viterbi, Controles de letra dudosa, Métricas musicales (+7 more)

### Community 1 - "Herramientas y distribución"
Cohesion: 0.19
Nodes (14): Deno, Componentes EJS, ffprobe, Inventario de licencias, Linux x86_64, Importación local, macOS Apple Silicon Intel, Validación real offline (+6 more)

### Community 2 - "Audio y sincronización temporal"
Cohesion: 0.24
Nodes (12): Intervalos de acordes, FFmpeg, Líneas independientes de letra y acordes, Audio mono 16 kHz, Evaluación de letra cantada, Transcripción de letra, Audio mono 22.05 kHz, Reproducción local y seek (+4 more)

### Community 3 - "Persistencia y recuperación"
Cohesion: 0.39
Nodes (9): Publicación atómica, Cancelación de procesos, Trabajos con etapas independientes, Copia administrada de fuente, Correcciones manuales, Documento JSON versionado, Revisiones de reanálisis, Límites iniciales de recursos (+1 more)

### Community 4 - "Producto y arquitectura local"
Cohesion: 0.50
Nodes (8): Diseño inicial Mis Acordes, React TypeScript Vite, Entrega funcional progresiva, Mis Acordes, Procesamiento local sin conexión, Rust, Tauri 2, Entrada YouTube

### Community 5 - "Whisper y aceleración opcional"
Cohesion: 0.33
Nodes (6): Transcripción CPU, Aceleración NVIDIA Metal, NVIDIA RTX 5080, Whisper small multilingüe, Whisper large-v3-turbo, whisper.cpp whisper-cli

## Ambiguous Edges - Review These
- `Aceleración NVIDIA Metal` → `NVIDIA RTX 5080`  [AMBIGUOUS]
  docs/superpowers/specs/2026-12-01-mis-acordes-design.md · relation: conceptually_related_to

## Knowledge Gaps
- **8 isolated node(s):** `Deno`, `Componentes EJS`, `Whisper large-v3-turbo`, `Transcripción CPU`, `NVIDIA RTX 5080` (+3 more)
  These have ≤1 connection - possible missing edges or undocumented components.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **What is the exact relationship between `Aceleración NVIDIA Metal` and `NVIDIA RTX 5080`?**
  _Edge tagged AMBIGUOUS (relation: conceptually_related_to) - confidence is low._
- **Why does `Motor base de acordes Rust` connect `Armonía y evaluación musical` to `Audio y sincronización temporal`, `Persistencia y recuperación`, `Producto y arquitectura local`?**
  _High betweenness centrality (0.248) - this node is a cross-community bridge._
- **Why does `Mis Acordes` connect `Producto y arquitectura local` to `Armonía y evaluación musical`, `Herramientas y distribución`, `Audio y sincronización temporal`, `Persistencia y recuperación`?**
  _High betweenness centrality (0.205) - this node is a cross-community bridge._
- **Why does `Transcripción de letra` connect `Audio y sincronización temporal` to `Armonía y evaluación musical`, `Persistencia y recuperación`, `Producto y arquitectura local`, `Whisper y aceleración opcional`?**
  _High betweenness centrality (0.195) - this node is a cross-community bridge._
- **What connects `Deno`, `Componentes EJS`, `Whisper large-v3-turbo` to the rest of the system?**
  _8 weakly-connected nodes found - possible documentation gaps or missing edges._

## Snapshot Audit
- Source file: `D:\mis-acordes\docs\superpowers\specs\2026-12-01-mis-acordes-design.md`
- Semantic extraction: host agent, one source document; no AST/code extraction.
- Edge provenance: EXTRACTED 124, INFERRED 6, AMBIGUOUS 1.
- Node and edge source locations point to line numbers in the design.
- AMBIGUOUS GPU compatibility is unresolved; RTX 5080 hardware observation does not establish model support or performance.
- HTML uses the graphify vis-network CDN dependency; JSON and this report are fully local. This visualization is a development artifact, not the offline product.
