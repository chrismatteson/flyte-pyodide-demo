VERSION ?= 2.0.3
DIST_DIR = dist

.PHONY: all clean patch check-patch build-site-wheel serve

all: build-site-wheel

clean:
	rm -rf $(DIST_DIR)

# Download, patch, and repack flyte for pyodide
patch:
	python patch_flyte.py --version $(VERSION) --output-dir $(DIST_DIR)

# Verify patches still apply against a specific version
check-patch:
	@echo "==> Checking patches against flyte==$(VERSION)..."
	python patch_flyte.py --version $(VERSION) --output-dir $(DIST_DIR)-check
	rm -rf $(DIST_DIR)-check
	@echo "==> Patches apply cleanly!"

# Copy patched wheel into the static site
build-site-wheel: patch
	mkdir -p site/wheels
	cp $(DIST_DIR)/*.whl site/wheels/
	@echo "==> Wheel copied to site/wheels/"

# Serve the static site locally
serve: build-site-wheel
	@echo "==> Serving at http://localhost:8765"
	python -m http.server 8765 -d site
