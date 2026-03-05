# Flyte v2 Pyodide Playground

A browser-based playground that runs Flyte v2 tasks locally using [Pyodide](https://pyodide.org/) (Python in WebAssembly).

## Quick Start

```bash
pip install wheel   # needed to unpack/repack the flyte wheel
make serve
```

This will:
1. Download the `flyte` wheel from PyPI
2. Patch it for Pyodide compatibility (guard native-only imports)
3. Copy the patched wheel into `site/wheels/`
4. Start a local server at http://localhost:8765

## How It Works

The `patch_flyte.py` script monkey-patches the official `flyte` wheel to run in WebAssembly by:

- Replacing `flyte/syncify/` with a Pyodide-compatible version (uses `pyodide.ffi.run_sync` instead of threads)
- Guarding `obstore`, `grpcio`, and `keyring` imports (native extensions not needed for local execution)
- Making heavy module imports lazy (`_code_bundle`, `_deploy`, `_serve`)

The static site loads Pyodide, installs the patched wheel + dependencies via micropip, and provides a CodeMirror editor to write and run Flyte tasks locally.

Scripts can declare extra dependencies using [PEP 723](https://peps.python.org/pep-0723/) inline metadata:

```python
# /// script
# dependencies = ["polyglot-hello>=0.1.3"]
# ///
```

## Makefile Targets

| Target | Description |
|--------|-------------|
| `make serve` | Build and serve locally (default: port 8765) |
| `make patch` | Download and patch the flyte wheel |
| `make build-site-wheel` | Patch + copy wheel into `site/wheels/` |
| `make check-patch` | Verify patches apply cleanly |
| `make clean` | Remove build artifacts |

## Updating the Flyte Version

```bash
make clean
make serve VERSION=2.0.4
```

If patches fail to apply, update the string-match blocks in `patch_flyte.py`.
