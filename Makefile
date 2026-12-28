# 7aseb POS developer tasks. Run `make` or `make help` for the target list.

SHELL := /bin/sh
.DEFAULT_GOAL := help

NODE_DIR ?= $(HOME)/.nvm/versions/node/v24.7.0/bin
ifneq (,$(wildcard $(NODE_DIR)/npm))
export PATH := $(NODE_DIR):$(PATH)
endif

NODE_BIN := $(if $(wildcard $(NODE_DIR)/node),$(NODE_DIR)/node,node)

DATA_DIR ?= $(if $(SEVENASEB_DATA_DIR),$(abspath $(SEVENASEB_DATA_DIR)),$(CURDIR)/.data)
RUN_ENV = SEVENASEB_DATA_DIR="$(DATA_DIR)"

.PHONY: help info install setup rebuild-native dev run start dev-server serve dev-frontend \
	build build-backend build-frontend verify test lint format format-check typecheck \
	stop clean-ports clean reset-db reset-data pack dist-linux dist-mac dist-win

help: ## Show available targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  %-16s %s\n", $$1, $$2}' $(MAKEFILE_LIST)

info: ## Show tool versions, data directory, and ports
	@echo "Node:     $$("$(NODE_BIN)" --version 2>/dev/null || echo 'not found')"
	@echo "npm:      $$(npm --version 2>/dev/null || echo 'not found')"
	@echo "Data dir: $(DATA_DIR)"
	@echo "Ports:    3001 (POS), 3002 (KDS), 3003 (Server App)"

install: ## Install root and frontend dependencies
	npm install
	npm --prefix frontend install

setup: install ## Install dependencies and rebuild native modules
	npm run rebuild:native

rebuild-native: ## Rebuild better-sqlite3 for Electron
	npm run rebuild:native

dev: ## Build and launch Electron (uses DATA_DIR)
	$(RUN_ENV) npm run dev

run: dev ## Alias for dev

start: ## Launch Electron from the existing build (uses DATA_DIR)
	$(RUN_ENV) npm run start

dev-server: ## Build frontend and run POS, KDS, and Server App locally
	npm run build:frontend
	$(RUN_ENV) npm run dev:server

serve: dev-server ## Alias for dev-server

dev-frontend: ## Run the Next.js dev server
	npm run dev:frontend

build: ## Build backend and frontend
	npm run build

build-backend: ## Build backend to dist/
	npm run build:backend

build-frontend: ## Build static frontend to frontend/out/
	npm run build:frontend

verify: ## Run all checks and builds
	npm run verify

test: ## Run tests under Electron Node (optional: FILE=tests/name.test.ts)
	npm test $(if $(FILE),-- $(FILE),)

lint: ## Lint backend and frontend
	npm run lint

format: ## Format backend and frontend
	npm run format

format-check: ## Check formatting without writing
	npm run format:check

typecheck: ## Type-check backend and frontend
	npm run typecheck

stop: ## Stop services listening on dev ports 3001-3003
	"$(NODE_BIN)" scripts/clean-ports.cjs 3001 3002 3003

clean-ports: stop ## Alias for stop

clean: ## Remove generated build/package output (keeps DATA_DIR)
	rm -rf dist frontend/out frontend/.next release
	rm -f frontend/tsconfig.tsbuildinfo

reset-db: stop ## Delete database and JWT secret in DATA_DIR (fresh setup next start)
	@if [ -z "$(strip $(DATA_DIR))" ] || [ "$(DATA_DIR)" = "/" ] || [ "$(abspath $(DATA_DIR))" = "$(CURDIR)" ]; then \
		echo "Refusing to reset unsafe DATA_DIR: $(DATA_DIR)" >&2; exit 1; \
	fi
	rm -f "$(DATA_DIR)/7aseb.db" "$(DATA_DIR)/7aseb.db-wal" "$(DATA_DIR)/7aseb.db-shm" "$(DATA_DIR)/jwt-secret"
	@echo "Reset database in $(DATA_DIR)"

reset-data: stop ## Delete the whole DATA_DIR (database, media, backups, secret)
	@if [ -z "$(strip $(DATA_DIR))" ] || [ "$(DATA_DIR)" = "/" ] || [ "$(abspath $(DATA_DIR))" = "$(CURDIR)" ]; then \
		echo "Refusing to reset unsafe DATA_DIR: $(DATA_DIR)" >&2; exit 1; \
	fi
	rm -rf "$(DATA_DIR)"
	@echo "Removed data directory $(DATA_DIR)"

pack: ## Build unpacked app in release/
	npm run pack

dist-linux: ## Build Linux AppImage and deb
	npm run dist:linux

dist-mac: ## Build macOS dmg and zip for the current architecture
	npm run dist:mac

dist-win: ## Build Windows NSIS installer
	npm run dist:win
