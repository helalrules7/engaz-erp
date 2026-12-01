# Postgres 18 with pgBackRest from the PGDG repository the official image already uses (spec 11: daily backups + WAL).
FROM postgres:18@sha256:64c8b0d31e4ab6ea665e8426ea406a94bf52de3c05b3a4a8bf713704eefa9328
# Pinned: the PGDG package for this base. The build fails if the installed binary reports another version.
ARG PGBACKREST_VERSION=2.60.1
ARG PGBACKREST_PACKAGE=2.60.1-1.pgdg13+1
# The main PGDG repo keeps only the newest build of each package and moves older ones to apt-archive.postgresql.org, so
# the archive (same suite name plus -archive, same key) stays a source: the pinned build stays installable after PGDG moves on.
# The archive answers over https only, so ca-certificates comes first.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && echo "deb [signed-by=/usr/local/share/keyrings/postgres.gpg.asc] https://apt-archive.postgresql.org/pub/repos/apt trixie-pgdg-archive main" \
    >/etc/apt/sources.list.d/pgdg-archive.list \
  && apt-get update \
  && apt-get install -y --no-install-recommends "pgbackrest=${PGBACKREST_PACKAGE}" curl tzdata \
  && rm -rf /var/lib/apt/lists/* \
  && test "$(pgbackrest version)" = "pgBackRest ${PGBACKREST_VERSION}" \
  && install -d -o postgres -g postgres -m 0750 /var/lib/pgbackrest /var/log/pgbackrest /var/spool/pgbackrest
# A REPLICATION role (engaz_powersync) could open a logical slot of its own with test_decoding and read every change of
# the unpublished tables (password and refresh-token hashes). PowerSync decodes with pgoutput, which stays held to the
# publication, so the image keeps pgoutput and drops test_decoding (Task 3 review, Important 2). That closes this one
# route only: REPLICATION still allows BASE_BACKUP over the same connection (a copy of the whole cluster), which stock
# Postgres cannot refuse, so the PowerSync password is as sensitive as the owner's. Every password hash made with the
# API's pepper (Task 19, decision D-T3; on the server, all of them) stays safe from offline cracking in such a copy.
RUN rm -f /usr/lib/postgresql/18/lib/test_decoding.so \
  && rm -rf /usr/lib/postgresql/18/lib/bitcode/test_decoding /usr/lib/postgresql/18/lib/bitcode/test_decoding.index.bc \
  && test ! -e /usr/lib/postgresql/18/lib/test_decoding.so \
  && test -e /usr/lib/postgresql/18/lib/pgoutput.so
COPY pgbackrest.conf /etc/pgbackrest/pgbackrest.conf
COPY --chmod=0755 backup-loop.sh /usr/local/bin/engaz-backup-loop
