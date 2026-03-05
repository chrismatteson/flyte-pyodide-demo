// ==================== Examples ====================

const EXAMPLES = {
    hello: `import flyte

env = flyte.TaskEnvironment("playground")

@env.task
def say_hello(name: str) -> str:
    """A simple greeting task."""
    greeting = f"Hello, {name}! Welcome to Flyte v2."
    print(greeting)
    return greeting

# Run locally - just call the task directly!
result = say_hello(name="World")
print(f"Result: {result}")
`,

    polyglot: `# /// script
# dependencies = [
#    "flyte>=2.0.0b0",
#    "polyglot-hello>=0.1.3",
# ]
# ///

import polyglot_hello
import flyte

env = flyte.TaskEnvironment(
    name="hello_polyglot",
    resources=flyte.Resources(memory="250Mi"),
    image=flyte.Image.from_debian_base().with_pip_packages("polyglot-hello"),
)


@env.task
def hello_for_code(code: str) -> tuple[str, str, str]:
    greeting = polyglot_hello.get_by_code(code)
    return greeting.code, greeting.name, greeting.hello


@env.task
def main(letter: str) -> dict[str, str]:
    if not isinstance(letter, str) or len(letter) != 1 or not letter.isalpha():
        raise ValueError("letter must be a single alphabetic character")

    letter_lower = letter.lower()
    languages = polyglot_hello.list_languages()

    matching_primary_codes: list[str] = []
    for index in range(len(languages)):
        greeting = polyglot_hello.get_by_index(index)
        all_codes = [greeting.code, *list(greeting.codes or [])]
        all_codes_lower = [c.lower() for c in all_codes]
        if any(c.startswith(letter_lower) for c in all_codes_lower):
            matching_primary_codes.append(greeting.code)

    results = [hello_for_code(code=c) for c in matching_primary_codes]
    print(results)
    return {code: hello for (code, _name, hello) in results}

# Run locally
result = main(letter="e")
print(f"\\nLanguages starting with 'e':")
for code, hello in result.items():
    print(f"  {code}: {hello}")
`,

    types: `import flyte
from typing import List

env = flyte.TaskEnvironment("playground")

@env.task
def process_numbers(numbers: List[int], multiplier: float) -> List[float]:
    """Multiply each number in the list by a multiplier."""
    result = [n * multiplier for n in numbers]
    print(f"Input: {numbers}")
    print(f"Multiplier: {multiplier}")
    print(f"Output: {result}")
    return result

@env.task
def compute_stats(values: List[float]) -> str:
    """Compute basic statistics."""
    avg = sum(values) / len(values)
    min_val = min(values)
    max_val = max(values)
    summary = f"avg={avg:.2f}, min={min_val:.2f}, max={max_val:.2f}"
    print(f"Stats: {summary}")
    return summary

# Run locally
scaled = process_numbers(numbers=[1, 2, 3, 4, 5], multiplier=2.5)
stats = compute_stats(values=scaled)
print(f"\\nFinal result: {stats}")
`,

    chain: `import flyte

env = flyte.TaskEnvironment("playground")

@env.task
def extract(url: str) -> str:
    """Extract data from a source (simulated)."""
    print(f"Extracting data from: {url}")
    data = f"data-from-{url.split('/')[-1]}"
    return data

@env.task
def transform(raw_data: str) -> str:
    """Transform the raw data."""
    print(f"Transforming: {raw_data}")
    transformed = raw_data.upper().replace("-", "_")
    return transformed

@env.task
def load(data: str, destination: str) -> str:
    """Load data to a destination (simulated)."""
    print(f"Loading '{data}' to {destination}")
    return f"Loaded {data} -> {destination}"

# ETL pipeline - tasks calling tasks
raw = extract(url="https://example.com/dataset")
cleaned = transform(raw_data=raw)
result = load(data=cleaned, destination="warehouse")
print(f"\\nPipeline complete: {result}")
`,

    dataclass: `import flyte
from dataclasses import dataclass

@dataclass
class TrainingConfig:
    learning_rate: float
    epochs: int
    batch_size: int

@dataclass
class TrainingResult:
    accuracy: float
    loss: float
    model_name: str

env = flyte.TaskEnvironment("playground")

@env.task
def train_model(config: TrainingConfig, dataset_name: str) -> TrainingResult:
    """Simulate model training."""
    print(f"Training on '{dataset_name}' with config:")
    print(f"  lr={config.learning_rate}, epochs={config.epochs}, batch={config.batch_size}")

    # Simulated training
    import random
    accuracy = min(0.99, 0.5 + config.epochs * 0.05 + random.random() * 0.1)
    loss = max(0.01, 1.0 - accuracy + random.random() * 0.05)

    result = TrainingResult(
        accuracy=round(accuracy, 4),
        loss=round(loss, 4),
        model_name=f"{dataset_name}_model_v1"
    )
    print(f"  Result: accuracy={result.accuracy}, loss={result.loss}")
    return result

# Run training
config = TrainingConfig(learning_rate=0.001, epochs=10, batch_size=32)
result = train_model(config=config, dataset_name="iris")
print(f"\\nTrained model: {result.model_name}")
print(f"Accuracy: {result.accuracy}")
`,

    error: `import flyte

env = flyte.TaskEnvironment("playground")

@env.task
def validate_input(value: int) -> int:
    """Validate that input is positive."""
    if value < 0:
        raise ValueError(f"Input must be positive, got {value}")
    print(f"Input {value} is valid")
    return value

@env.task
def safe_divide(numerator: float, denominator: float) -> float:
    """Divide with error handling."""
    if denominator == 0:
        raise ZeroDivisionError("Cannot divide by zero!")
    result = numerator / denominator
    print(f"{numerator} / {denominator} = {result}")
    return result

# Test valid case
try:
    val = validate_input(value=42)
    result = safe_divide(numerator=100.0, denominator=float(val))
    print(f"Success: {result}")
except Exception as e:
    print(f"Error: {e}")

# Test error case
print()
try:
    val = validate_input(value=-1)
except ValueError as e:
    print(f"Caught expected error: {e}")
`
};

// ==================== Editor Setup ====================

const editor = CodeMirror.fromTextArea(document.getElementById('editor'), {
    mode: 'python',
    theme: 'dracula',
    lineNumbers: true,
    indentUnit: 4,
    tabSize: 4,
    indentWithTabs: false,
    matchBrackets: true,
    autoCloseBrackets: true,
    extraKeys: {
        'Ctrl-Enter': () => runCode(),
        'Cmd-Enter': () => runCode(),
        'Tab': (cm) => {
            if (cm.somethingSelected()) {
                cm.indentSelection('add');
            } else {
                cm.replaceSelection('    ', 'end');
            }
        }
    }
});

// Load initial example
editor.setValue(EXAMPLES.hello);

function loadExample(name) {
    editor.setValue(EXAMPLES[name] || '# Example not found');
    // Update active button
    document.querySelectorAll('.example-btn').forEach(btn => btn.classList.remove('active'));
    event.target.classList.add('active');
    clearOutput();
}

// ==================== Output ====================

const outputEl = document.getElementById('output');

function appendOutput(text, className = '') {
    const span = document.createElement('span');
    if (className) span.className = className;
    span.textContent = text + '\n';
    outputEl.appendChild(span);
    outputEl.scrollTop = outputEl.scrollHeight;
}

function clearOutput() {
    outputEl.innerHTML = '';
}

// ==================== Resize Handle ====================

const resizeHandle = document.getElementById('resizeHandle');
const outputPanel = document.getElementById('outputPanel');
let isResizing = false;

resizeHandle.addEventListener('mousedown', (e) => {
    isResizing = true;
    document.addEventListener('mousemove', handleResize);
    document.addEventListener('mouseup', () => {
        isResizing = false;
        document.removeEventListener('mousemove', handleResize);
    });
});

function handleResize(e) {
    if (!isResizing) return;
    const containerRect = document.querySelector('.editor-panel').getBoundingClientRect();
    const newHeight = containerRect.bottom - e.clientY;
    outputPanel.style.height = Math.max(80, Math.min(newHeight, containerRect.height - 100)) + 'px';
    editor.refresh();
}

// ==================== PEP 723 Script Metadata ====================

// Packages that are already installed as part of the base Pyodide + flyte deps
const BASE_PACKAGES = new Set([
    'flyte', 'protobuf', 'cloudpickle', 'docstring-parser', 'pyyaml',
    'packaging', 'fsspec', 'toml', 'msgpack', 'aiofiles', 'annotated-types',
    'pydantic-core', 'pydantic', 'mashumaro', 'async-lru', 'aiolimiter',
    'httpx', 'httpcore', 'anyio', 'sniffio', 'h11', 'idna', 'certifi',
    'click', 'rich', 'flyteidl2',
]);

function parseScriptDeps(code) {
    // Parse PEP 723 inline script metadata to extract dependencies
    const lines = code.split('\n');
    let inBlock = false;
    let metadataLines = [];

    for (const line of lines) {
        if (line.trim() === '# /// script') {
            inBlock = true;
            continue;
        }
        if (inBlock && line.trim() === '# ///') {
            break;
        }
        if (inBlock && line.startsWith('#')) {
            metadataLines.push(line.slice(1)); // strip leading #
        }
    }

    if (metadataLines.length === 0) return [];

    // Simple TOML-like parsing for dependencies array
    const deps = [];
    let inDeps = false;
    for (const line of metadataLines) {
        const trimmed = line.trim();
        if (trimmed.startsWith('dependencies')) {
            inDeps = true;
            continue;
        }
        if (inDeps) {
            if (trimmed === ']') break;
            // Extract package name from quoted string like '"flyte>=2.0.0b0",'
            const match = trimmed.match(/["']([^"']+)["']/);
            if (match) {
                // Extract just the package name (before any version specifier)
                const pkgSpec = match[1];
                const pkgName = pkgSpec.split(/[>=<!\[]/)[0].trim();
                if (!BASE_PACKAGES.has(pkgName.toLowerCase())) {
                    deps.push(pkgSpec);
                }
            }
        }
    }

    return deps;
}

// Track which extra packages we've already installed this session
const installedExtras = new Set();

async function installScriptDeps(code) {
    const deps = parseScriptDeps(code);
    const toInstall = deps.filter(d => {
        const name = d.split(/[>=<!\[]/)[0].trim().toLowerCase();
        return !installedExtras.has(name);
    });

    if (toInstall.length === 0) return;

    appendOutput(`Installing script dependencies: ${toInstall.join(', ')}...`, 'info');

    for (const dep of toInstall) {
        const name = dep.split(/[>=<!\[]/)[0].trim().toLowerCase();
        try {
            await pyodide.runPythonAsync(`
import micropip
await micropip.install('${dep}')
`);
            installedExtras.add(name);
            appendOutput(`  Installed ${dep}`, 'info');
        } catch (err) {
            appendOutput(`  Failed to install ${dep}: ${err.message}`, 'error');
        }
    }
}

// ==================== Pyodide ====================

let pyodide = null;
const statusEl = document.getElementById('status');
const runBtn = document.getElementById('runBtn');

async function initPyodide() {
    try {
        appendOutput('Initializing Pyodide runtime...', 'info');

        pyodide = await loadPyodide();
        appendOutput('Pyodide loaded. Installing dependencies...', 'info');

        // Use Python-side micropip to control deps properly
        await pyodide.loadPackage(['micropip']);

        // Install all deps with deps=False to avoid version conflicts with
        // Pyodide built-in packages (e.g. typing-extensions 4.11 vs >=4.14)
        appendOutput('Installing dependencies (this may take a moment)...', 'info');
        await pyodide.runPythonAsync(`
import micropip

# All installs use deps=False to bypass strict version checks against
# Pyodide built-in packages. We install transitive deps explicitly.
deps = [
    'protobuf',
    'cloudpickle',
    'docstring-parser',
    'pyyaml',
    'packaging',
    'fsspec',
    'toml',
    'msgpack',
    'aiofiles',
    'annotated-types',
    'pydantic-core',
    'pydantic',
    'mashumaro',
    'async-lru',
    'aiolimiter',
    'httpx',
    'httpcore',
    'anyio',
    'sniffio',
    'h11',
    'idna',
    'certifi',
    'click',
    'rich',
    'flyteidl2',
]
failed = []
for dep in deps:
    try:
        await micropip.install(dep, deps=False)
    except Exception as e:
        failed.append(dep)
        print(f"Warning: could not install {dep}: {e}")
if failed:
    print(f"Failed deps: {failed}")
    # Retry failed packages with deps=True as fallback
    for dep in failed:
        try:
            await micropip.install(dep)
        except Exception as e:
            print(f"Retry also failed for {dep}: {e}")
`);

        // Fetch the patched wheel and write it to Pyodide's virtual FS
        // to avoid micropip race condition with local URL fetching
        appendOutput('Installing patched flyte SDK...', 'info');
        const wheelResponse = await fetch('./wheels/flyte-2.0.3-py3-none-any.whl?v=' + Date.now());
        const wheelData = await wheelResponse.arrayBuffer();
        pyodide.FS.writeFile('/tmp/flyte-2.0.3-py3-none-any.whl', new Uint8Array(wheelData));

        await pyodide.runPythonAsync(`
import micropip
await micropip.install('emfs:///tmp/flyte-2.0.3-py3-none-any.whl', deps=False)
`);

        // Set up the flyte environment - bypass flyte.init() which pulls in
        // too many modules. Instead, directly set the minimal config needed
        // for local task execution.
        await pyodide.runPythonAsync(`
import os, sys
os.environ['PROTOCOL_BUFFERS_PYTHON_IMPLEMENTATION'] = 'python'

# Manually initialize flyte's internal config for local-only use
# This avoids importing heavy modules (code_bundle, deploy, etc.)
from pathlib import Path
from flyte._initialize import _InitConfig, _init_config, _init_lock
import flyte._initialize

with _init_lock:
    flyte._initialize._init_config = _InitConfig(
        root_dir=Path("/tmp"),
    )

print("Flyte v2 SDK initialized for local execution!")
`);

        statusEl.textContent = 'Ready';
        statusEl.className = 'status-badge ready';
        runBtn.disabled = false;
        clearOutput();
        appendOutput('Flyte v2 Playground ready! Click "Run Local" or press Ctrl+Enter.', 'success');

    } catch (err) {
        console.error('Pyodide init error:', err);
        appendOutput(`Failed to initialize: ${err.message}`, 'error');
        appendOutput('', '');
        appendOutput('This may be due to missing dependencies. Check the console for details.', 'warning');
        statusEl.textContent = 'Error';
        statusEl.className = 'status-badge';
    }
}

async function runCode() {
    if (!pyodide) {
        appendOutput('Pyodide not ready yet. Please wait...', 'warning');
        return;
    }

    const code = editor.getValue();
    runBtn.disabled = true;
    runBtn.innerHTML = '<span>&#9654;</span> Running...';
    clearOutput();

    try {
        // Install any dependencies declared in PEP 723 script metadata
        await installScriptDeps(code);

        // Redirect stdout/stderr to our output panel
        await pyodide.runPythonAsync(`
import sys
import io

class _OutputCapture:
    def __init__(self, callback):
        self._callback = callback
        self._buffer = ""
    def write(self, text):
        self._buffer += text
        while "\\n" in self._buffer:
            line, self._buffer = self._buffer.split("\\n", 1)
            self._callback(line)
    def flush(self):
        if self._buffer:
            self._callback(self._buffer)
            self._buffer = ""
    def fileno(self):
        raise io.UnsupportedOperation("fileno")

_lines = []
def _capture_line(line):
    _lines.append(line)

sys.stdout = _OutputCapture(_capture_line)
sys.stderr = _OutputCapture(lambda line: _lines.append(("ERR", line)))
`);

        await pyodide.runPythonAsync(code);

        // Flush and collect output
        await pyodide.runPythonAsync(`
sys.stdout.flush()
sys.stderr.flush()
`);

        const lines = pyodide.globals.get('_lines').toJs();
        for (const line of lines) {
            if (Array.isArray(line) && line[0] === 'ERR') {
                appendOutput(line[1], 'error');
            } else {
                appendOutput(line);
            }
        }

        // Reset stdout/stderr
        await pyodide.runPythonAsync(`
sys.stdout = sys.__stdout__
sys.stderr = sys.__stderr__
_lines.clear()
`);

    } catch (err) {
        // Reset stdout/stderr on error too
        try {
            await pyodide.runPythonAsync(`
import sys
sys.stdout = sys.__stdout__
sys.stderr = sys.__stderr__
`);
        } catch (e) {}

        // Also collect any captured output before the error
        const errMsg = err.message || String(err);
        try {
            await pyodide.runPythonAsync(`
sys.stdout.flush()
sys.stderr.flush()
`);
            const preErrLines = pyodide.globals.get('_lines').toJs();
            for (const line of preErrLines) {
                if (Array.isArray(line) && line[0] === 'ERR') {
                    appendOutput(line[1], 'error');
                } else {
                    appendOutput(line);
                }
            }
        } catch (e2) {}
        appendOutput(errMsg, 'error');
    }

    runBtn.disabled = false;
    runBtn.innerHTML = '<span>&#9654;</span> Run Local';
}

// Start loading
initPyodide();
