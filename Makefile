.PHONY: dev build lint test

dev:
	docker-compose up

build:
	cd api && npm run build
	cd web && npm run build

lint:
	cd api && npm run lint
	cd web && npm run lint

test:
	cd api && npm test
	cd web && npm test
