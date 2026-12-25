SHELL := /bin/bash
ENV := set -a; [ -f .env ] && . ./.env; set +a;

.PHONY: dev dev-api dev-client try check check-api check-client fmt build client docker desktop desktop-macos desktop-macos-dmg desktop-windows clean

VERSION ?= $(strip $(shell cat VERSION))
GITHUB_CLIENT_ID ?=
GITHUB_APP_SLUG ?=
AZURE_CLIENT_ID ?=
GITHUB_BOARDS ?=
AZURE_BOARDS ?=
ARCH ?= $(shell go env GOARCH)
DESKTOP_IDS := $(ENV) github_id="$(GITHUB_CLIENT_ID)"; github_slug="$(GITHUB_APP_SLUG)"; azure_id="$(AZURE_CLIENT_ID)"; \
	github_boards="$(GITHUB_BOARDS)"; azure_boards="$(AZURE_BOARDS)"; \
	[ -n "$${github_id:-$$FUDA_GITHUB_CLIENT_ID}" ] && [ -n "$${github_slug:-$$FUDA_GITHUB_APP_SLUG}" ] || { echo "The desktop build needs GITHUB_CLIENT_ID and GITHUB_APP_SLUG (or FUDA_GITHUB_CLIENT_ID and FUDA_GITHUB_APP_SLUG in the env file)"; exit 1; };
SERVER_LDFLAGS := -X fuda/internal/version.Fuda=$(VERSION)
DESKTOP_LDFLAGS := $(SERVER_LDFLAGS) -X main.githubClientID=$${github_id:-$$FUDA_GITHUB_CLIENT_ID} -X main.githubAppSlug=$${github_slug:-$$FUDA_GITHUB_APP_SLUG} -X main.azureClientID=$${azure_id:-$$FUDA_AZURE_CLIENT_ID} -X 'main.githubBoards=$${github_boards:-$$FUDA_GITHUB_BOARDS}' -X 'main.azureBoards=$${azure_boards:-$$FUDA_AZURE_BOARDS}'

dev:
	$(MAKE) -j2 dev-api dev-client

# Runs another worktree's branch here without touching that worktree. Goes back to origin/main on
# exit, because a branch cut before this target existed has no `try` to run next time.
try:
	@[ -n "$(BRANCH)" ] || { echo "usage: make try BRANCH=<branch>"; exit 1; }
	@git diff --quiet HEAD || { echo "This checkout has local changes; commit or discard them first."; exit 1; }
	git fetch -q origin
	git switch -q --detach "$(BRANCH)"
	pnpm -C client install --frozen-lockfile
	@trap 'git switch -q --detach origin/main && pnpm -C client install --frozen-lockfile >/dev/null' EXIT; \
		trap 'exit 130' INT TERM; $(MAKE) dev

dev-api:
	go -C api build -ldflags="$(SERVER_LDFLAGS)" -o ../bin/fuda ./cmd/fuda
	$(ENV) ./bin/fuda

dev-client: client/node_modules
	pnpm -C client dev

check: check-api check-client

check-api:
	cd api && golangci-lint run ./... && go test ./...

check-client: client/node_modules
	pnpm -C client lint
	pnpm -C client fmt:check
	pnpm -C client typecheck
	pnpm -C client test

fmt: client/node_modules
	cd api && golangci-lint fmt ./...
	pnpm -C client fmt

client: client/node_modules
	pnpm -C client build

build: client
	go -C api build -ldflags="$(SERVER_LDFLAGS)" -o ../bin/fuda ./cmd/fuda

desktop: desktop-macos desktop-windows

desktop-macos: client
	$(DESKTOP_IDS) \
	CGO_ENABLED=1 GOOS=darwin GOARCH=$(ARCH) MACOSX_DEPLOYMENT_TARGET=13.0 CGO_LDFLAGS=-mmacosx-version-min=13.0 \
		go -C api build -trimpath -ldflags="-s -w $(DESKTOP_LDFLAGS)" -o ../bin/fuda.app/Contents/MacOS/fuda-desktop ./cmd/fuda-desktop
	CGO_ENABLED=0 GOOS=darwin GOARCH=$(ARCH) \
		go -C api build -trimpath -ldflags="-s -w $(SERVER_LDFLAGS)" -o ../bin/fuda.app/Contents/MacOS/fuda ./cmd/fuda-cli
	mkdir -p bin/fuda.app/Contents/Resources
	cp api/cmd/fuda-desktop/icon.icns bin/fuda.app/Contents/Resources/icon.icns
	sed 's/@VERSION@/$(VERSION)/' api/cmd/fuda-desktop/Info.plist > bin/fuda.app/Contents/Info.plist
	codesign --force --sign - --identifier io.nimbus-tech.fuda.cli bin/fuda.app/Contents/MacOS/fuda
	codesign --force --sign - --identifier io.nimbus-tech.fuda bin/fuda.app
	touch bin/fuda.app

desktop-macos-dmg: desktop-macos
	rm -rf bin/dmg-staging bin/fuda-desktop_darwin_$(ARCH).dmg
	mkdir bin/dmg-staging
	cp -R bin/fuda.app bin/dmg-staging/fuda.app
	ln -s /Applications bin/dmg-staging/Applications
	hdiutil create -volname fuda -format UDZO -srcfolder bin/dmg-staging bin/fuda-desktop_darwin_$(ARCH).dmg
	rm -rf bin/dmg-staging

desktop-windows: client
	$(DESKTOP_IDS) \
	CGO_ENABLED=0 GOOS=windows GOARCH=amd64 \
		go -C api build -trimpath -ldflags="-s -w -H=windowsgui $(DESKTOP_LDFLAGS)" -o ../bin/fuda-desktop.exe ./cmd/fuda-desktop

docker:
	docker build --build-arg VERSION=$(VERSION) -t fuda:$(VERSION) -t fuda:latest .

clean:
	rm -rf bin .fuda-cache
	find api/internal/web/dist -mindepth 1 ! -name .gitkeep -delete

client/node_modules: client/package.json client/pnpm-lock.yaml
	pnpm -C client install --frozen-lockfile
	touch client/node_modules
