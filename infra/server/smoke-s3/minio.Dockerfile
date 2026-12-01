# The smoke run's local S3 (repo2 stand-in): MinIO and its client built from source at pinned releases (the upstream
# images are no longer published). Used only by smoke.sh and CI through smoke-s3.yaml; the server never runs it.
# Each source is pinned by its release tag AND commit; the build fails if the tag points anywhere else.
FROM golang:1.24.8-bookworm@sha256:4ed690d6649d63c312b99a6120025ec79ce3b542968a37da53d6236c7c61a848 AS build
ARG MINIO_TAG=RELEASE.2025-10-15T17-29-55Z
ARG MINIO_SHA=9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a
ARG MC_TAG=RELEASE.2025-08-13T08-35-41Z
ARG MC_SHA=7394ce0dd2a80935aded936b09fa12cbb3cb8096
ENV CGO_ENABLED=0 GOFLAGS=-trimpath
RUN set -eux; \
  git clone --quiet https://github.com/minio/minio /src/minio; \
  git -C /src/minio checkout --quiet "$MINIO_SHA"; \
  test "$(git -C /src/minio rev-parse "refs/tags/$MINIO_TAG^{commit}")" = "$MINIO_SHA"; \
  git clone --quiet https://github.com/minio/mc /src/mc; \
  git -C /src/mc checkout --quiet "$MC_SHA"; \
  test "$(git -C /src/mc rev-parse "refs/tags/$MC_TAG^{commit}")" = "$MC_SHA"; \
  cd /src/minio && go build -o /out/minio . ; \
  cd /src/mc && go build -o /out/mc .; \
  mkdir /out/data

FROM gcr.io/distroless/static-debian12@sha256:afa5c872c891853ca7fcf1f12c3edb23f7eeef36189728842dd51042ff57f7ab
COPY --from=build /out/minio /out/mc /usr/local/bin/
# distroless "nonroot" is uid 65532; the data folder is its own, so the volume made on first mount is writable.
COPY --from=build --chown=65532:65532 /out/data /data
USER 65532:65532
ENTRYPOINT ["/usr/local/bin/minio"]
