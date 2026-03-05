#!/usr/bin/env python3
"""
Patches the flyte wheel to make it compatible with Pyodide.

Removes/guards imports of native extensions that can't run in WebAssembly:
  - obstore (Rust native extension)
  - grpcio (C/Rust native extension)
  - keyring (system keychain access)

These are only needed for remote execution - local execution works without them.
"""

import argparse
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def patch_storage_storage(content: str) -> str:
    """Guard obstore imports in flyte/storage/_storage.py"""

    # Replace the top-level obstore and fsspec imports
    old_imports = """import fsspec
import obstore
from fsspec.asyn import AsyncFileSystem
from fsspec.utils import get_protocol
from obstore.exceptions import GenericError
from obstore.fsspec import register
from obstore.store import ObjectStore"""

    new_imports = """try:
    import fsspec
    from fsspec.asyn import AsyncFileSystem
    from fsspec.utils import get_protocol
    _HAS_FSSPEC = True
except ImportError:
    fsspec = None
    AsyncFileSystem = object
    _HAS_FSSPEC = False
    def get_protocol(path):
        if "://" in str(path):
            return str(path).split("://")[0]
        return "file"

try:
    import obstore
    from obstore.exceptions import GenericError
    from obstore.fsspec import register as _obstore_register
    from obstore.store import ObjectStore
    _HAS_OBSTORE = True
except ImportError:
    obstore = None
    GenericError = OSError
    ObjectStore = None
    _HAS_OBSTORE = False"""

    if old_imports not in content:
        print("  WARNING: storage/_storage.py imports block not found (may already be patched or changed)")
        return content

    content = content.replace(old_imports, new_imports)

    # Guard the bottom-level registrations
    old_register = """register(_OBSTORE_SUPPORTED_PROTOCOLS, asynchronous=True)
fsspec.register_implementation("flyte", FlyteFS, clobber=True)"""

    new_register = """if _HAS_OBSTORE:
    _obstore_register(_OBSTORE_SUPPORTED_PROTOCOLS, asynchronous=True)

if _HAS_FSSPEC:
    fsspec.register_implementation("flyte", FlyteFS, clobber=True)"""

    if old_register not in content:
        print("  WARNING: storage/_storage.py register block not found")
    else:
        content = content.replace(old_register, new_register)

    # Make the protocol list conditional on obstore
    content = content.replace(
        '_OBSTORE_SUPPORTED_PROTOCOLS = ["s3", "gs", "abfs", "abfss"]',
        '_OBSTORE_SUPPORTED_PROTOCOLS = ["s3", "gs", "abfs", "abfss"] if _HAS_OBSTORE else []',
    )

    return content


def patch_parallel_reader(content: str) -> str:
    """Guard obstore import in flyte/storage/_parallel_reader.py"""

    old = "import obstore"
    new = """try:
    import obstore
    _HAS_OBSTORE = True
except ImportError:
    obstore = None
    _HAS_OBSTORE = False"""

    if old not in content:
        print("  WARNING: _parallel_reader.py obstore import not found")
        return content

    # Only replace the first standalone import, not any inside TYPE_CHECKING
    content = content.replace(old, new, 1)
    return content


def patch_dataframe(content: str) -> str:
    """Guard obstore import in flyte/io/_dataframe/dataframe.py"""

    old = "from obstore.exceptions import GenericError"
    new = """try:
    from obstore.exceptions import GenericError
except ImportError:
    GenericError = OSError"""

    if old not in content:
        print("  WARNING: dataframe.py obstore import not found")
        return content

    content = content.replace(old, new, 1)
    return content


def patch_model_loader(content: str) -> str:
    """Guard obstore imports in flyte/app/extras/_model_loader/loader.py"""

    # Guard 'import obstore'
    content = content.replace(
        "import obstore\n",
        "try:\n    import obstore\n    _HAS_OBSTORE = True\nexcept ImportError:\n    obstore = None\n    _HAS_OBSTORE = False\n",
        1,
    )

    # Guard 'from obstore.store import ObjectStore'
    content = content.replace(
        "from obstore.store import ObjectStore",
        "try:\n    from obstore.store import ObjectStore\nexcept ImportError:\n    ObjectStore = None",
        1,
    )

    return content


def patch_syncify(content: str) -> str:
    """Replace syncify/__init__.py with a Pyodide-compatible version.

    In Pyodide, threads are not supported, so we can't use the background loop.
    Instead, we provide a simple wrapper that:
    - For sync calls: uses asyncio.run() or the running loop
    - For .aio() calls: returns the coroutine directly
    """
    return '''"""
Pyodide-compatible syncify module.
Threads are not available in WebAssembly, so we use
pyodide.ffi.run_sync() to run coroutines synchronously.
"""
from __future__ import annotations

import asyncio
import functools
import inspect
from typing import Any, Awaitable, Callable, ParamSpec, TypeVar, overload

from pyodide.ffi import run_sync

P = ParamSpec("P")
R_co = TypeVar("R_co", covariant=True)


class SyncFunction:
    pass


class SyncGenFunction:
    pass


class _SyncWrapper:
    def __init__(self, fn, underlying_obj=None):
        self.fn = fn
        self._underlying_obj = underlying_obj
        functools.update_wrapper(self, fn)

    def __get__(self, instance, owner):
        fn = self.fn
        if instance is not None:
            fn = self.fn.__get__(instance, owner)
        if instance is None and owner is not None and self._underlying_obj is not None:
            fn = self._underlying_obj.__get__(None, owner)
        wrapper = _SyncWrapper(fn, underlying_obj=self._underlying_obj)
        functools.update_wrapper(wrapper, self.fn)
        return wrapper

    def __call__(self, *args, **kwargs):
        coro_fn = self.fn
        if inspect.isasyncgenfunction(coro_fn):
            raise RuntimeError("Async generators cannot be called synchronously in Pyodide")
        coro = coro_fn(*args, **kwargs)
        # Use Pyodide\\'s run_sync to execute coroutines synchronously
        # even when there is already a running event loop
        return run_sync(coro)

    def aio(self, *args, **kwargs):
        fn = self.fn
        if inspect.isasyncgenfunction(fn):
            return fn(*args, **kwargs)
        return fn(*args, **kwargs)


class Syncify:
    def __init__(self, name: str = "flyte_syncify"):
        pass  # No background thread in Pyodide

    @overload
    def __call__(self, func: Callable[P, Awaitable[R_co]]) -> Any: ...

    @overload
    def __call__(self, func: classmethod) -> Any: ...

    @overload
    def __call__(self, func: staticmethod) -> Any: ...

    def __call__(self, func):
        if isinstance(func, classmethod):
            inner = func.__func__
            wrapper = _SyncWrapper(inner, underlying_obj=func)
            return classmethod(wrapper)
        elif isinstance(func, staticmethod):
            inner = func.__func__
            wrapper = _SyncWrapper(inner, underlying_obj=func)
            return staticmethod(wrapper)
        else:
            return _SyncWrapper(func)


syncify = Syncify()

__all__ = ["Syncify", "syncify"]
'''


def patch_utils_init(content: str) -> str:
    """Make module_loader import lazy in flyte/_utils/__init__.py.

    module_loader imports flyte._code_bundle._ignore which triggers
    flyte._code_bundle.__init__ which imports bundle.py with heavy deps.
    None of this is needed for local execution.
    """

    old = """from .module_loader import adjust_sys_path, load_python_modules"""
    new = """# Lazy import: module_loader pulls in _code_bundle which has heavy deps
def adjust_sys_path(*args, **kwargs):
    from .module_loader import adjust_sys_path as _adjust
    return _adjust(*args, **kwargs)

def load_python_modules(*args, **kwargs):
    from .module_loader import load_python_modules as _load
    return _load(*args, **kwargs)"""

    if old not in content:
        print("  WARNING: _utils/__init__.py module_loader import not found")
        return content

    content = content.replace(old, new)
    return content


def patch_code_bundle_init(content: str) -> str:
    """Guard heavy imports in flyte/_code_bundle/__init__.py.

    bundle.py imports flyte._status, flyte.models, async_lru, flyteidl2 etc.
    Only _ignore is needed by module_loader, and even that is lazy now.
    """

    old = """from ._ignore import GitIgnore, IgnoreGroup, StandardIgnore
from ._utils import CopyFiles
from .bundle import build_code_bundle, build_pkl_bundle, download_bundle

__all__ = ["CopyFiles", "build_code_bundle", "build_pkl_bundle", "default_ignores", "download_bundle"]


default_ignores = [GitIgnore, StandardIgnore, IgnoreGroup]"""

    new = """from ._ignore import GitIgnore, IgnoreGroup, StandardIgnore

try:
    from ._utils import CopyFiles
    from .bundle import build_code_bundle, build_pkl_bundle, download_bundle
except ImportError:
    CopyFiles = None
    build_code_bundle = build_pkl_bundle = download_bundle = None

__all__ = ["CopyFiles", "build_code_bundle", "build_pkl_bundle", "default_ignores", "download_bundle"]


default_ignores = [GitIgnore, StandardIgnore, IgnoreGroup]"""

    if old not in content:
        print("  WARNING: _code_bundle/__init__.py imports not found")
        return content

    content = content.replace(old, new)
    return content


def patch_init(content: str) -> str:
    """Guard imports in flyte/__init__.py that pull in grpc/remote/heavy deps"""

    # Guard _deploy import (pulls in grpc)
    content = content.replace(
        "from ._deploy import build_images, deploy",
        "try:\n    from ._deploy import build_images, deploy\nexcept ImportError:\n    build_images = deploy = None",
    )

    # Guard _serve import (pulls in grpc)
    content = content.replace(
        "from ._serve import AppHandle, serve, with_servecontext",
        "try:\n    from ._serve import AppHandle, serve, with_servecontext\nexcept ImportError:\n    AppHandle = serve = with_servecontext = None",
    )

    return content


def patch_file(base_dir: Path, rel_path: str, patch_fn):
    """Apply a patch function to a file."""
    fpath = base_dir / rel_path
    if not fpath.exists():
        print(f"  SKIP: {rel_path} (not found)")
        return False

    content = fpath.read_text()
    patched = patch_fn(content)

    if content == patched:
        print(f"  SKIP: {rel_path} (no changes needed)")
        return False

    fpath.write_text(patched)
    print(f"  PATCHED: {rel_path}")
    return True


def remove_dependency(metadata_path: Path, dep_name: str):
    """Remove a dependency from the wheel METADATA file."""
    if not metadata_path.exists():
        return
    content = metadata_path.read_text()
    lines = content.split("\n")
    new_lines = []
    for line in lines:
        if line.startswith("Requires-Dist:") and dep_name in line.split(";")[0]:
            print(f"  REMOVED dep: {line.strip()}")
            continue
        new_lines.append(line)
    metadata_path.write_text("\n".join(new_lines))


def main():
    parser = argparse.ArgumentParser(description="Patch flyte wheel for Pyodide compatibility")
    parser.add_argument("--version", default="2.0.3", help="Flyte version to patch (default: 2.0.3)")
    parser.add_argument("--output-dir", default="dist", help="Output directory for patched wheel")
    parser.add_argument("--skip-download", action="store_true", help="Skip downloading (use existing unpacked dir)")
    args = parser.parse_args()

    version = args.version
    output_dir = Path(args.output_dir)
    output_dir.mkdir(exist_ok=True)

    wheel_name = f"flyte-{version}-py3-none-any.whl"
    unpacked_dir = output_dir / f"flyte-{version}"

    if not args.skip_download:
        print(f"==> Downloading flyte=={version}...")
        subprocess.run(
            ["pip", "download", f"flyte=={version}", "--no-deps", "--dest", str(output_dir)],
            check=True,
        )

        print("==> Unpacking wheel...")
        subprocess.run(
            ["python", "-m", "wheel", "unpack", str(output_dir / wheel_name), "--dest", str(output_dir)],
            check=True,
        )

    flyte_dir = unpacked_dir / "flyte"
    if not flyte_dir.exists():
        print(f"ERROR: {flyte_dir} not found. Check version number.")
        sys.exit(1)

    print("==> Applying patches...")

    patches = [
        ("flyte/storage/_storage.py", patch_storage_storage),
        ("flyte/storage/_parallel_reader.py", patch_parallel_reader),
        ("flyte/io/_dataframe/dataframe.py", patch_dataframe),
        ("flyte/app/extras/_model_loader/loader.py", patch_model_loader),
        ("flyte/syncify/__init__.py", patch_syncify),
        ("flyte/_utils/__init__.py", patch_utils_init),
        ("flyte/_code_bundle/__init__.py", patch_code_bundle_init),
        ("flyte/__init__.py", patch_init),
    ]

    for rel_path, patch_fn in patches:
        patch_file(unpacked_dir, rel_path, patch_fn)

    # Remove native-only dependencies from METADATA
    print("==> Removing native-only dependencies from METADATA...")
    dist_info = unpacked_dir / f"flyte-{version}.dist-info"
    if not dist_info.exists():
        # Try alternate naming
        for d in unpacked_dir.iterdir():
            if d.is_dir() and d.name.endswith(".dist-info"):
                dist_info = d
                break

    metadata_path = dist_info / "METADATA" if dist_info.exists() else None
    if metadata_path and metadata_path.exists():
        for dep in ["obstore", "grpcio", "keyring", "rich-click"]:
            remove_dependency(metadata_path, dep)

    print("==> Repacking wheel...")
    subprocess.run(
        ["python", "-m", "wheel", "pack", str(unpacked_dir), "--dest-dir", str(output_dir)],
        check=True,
    )

    print(f"==> Done! Patched wheel in {output_dir}/")
    for whl in output_dir.glob("*.whl"):
        print(f"  {whl}")


if __name__ == "__main__":
    main()
