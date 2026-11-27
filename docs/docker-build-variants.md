# Deployment Docker build variants

For browser-backed BTU card-check PDFs, see the separate
[opt-in derived PDF image](docker-pdf.md). Standard recipes below stay browser-free.

Run builds from the repository root; the final `.` is the build context.
Do not use `docker/` as the context. All `COPY` source paths and ignore
patterns are relative to the repository root, not to the Dockerfile directory.

```sh
docker build -f docker/Dockerfile.universal -t sirius:universal .
docker build -f docker/Dockerfile.freeman -t sirius:freeman .
docker build -f docker/Dockerfile.bao -t sirius:bao .
docker build -f docker/Dockerfile.t631 -t sirius:t631 .
docker build -t sirius:latest .
```

The universal recipe is authoritative. Named recipes and the root Dockerfile are identical ordinary-file copies. Docker selects the adjacent `<recipe>.dockerignore`, which replaces rather than extends the root baseline. Every companion must include the complete baseline and only its approved exclusions. Never pass database or vendor secrets as build arguments.

Freeman excludes `components/grievance*`, `components/*sftp*`, `components/*edi*`, and `components/worker.login`. Other core variants currently add no exclusions. Source exclusions happen before discovery and compilation; dependency validation is never relaxed.

Optional components own any additional recipes, operator instructions, and approved exclusion declarations in their own directories. Their developer-check declarations extend the same recipe and baseline verification, and disappear when the source is removed. See each installed component's documentation for its build command.

After changing the universal recipe or root ignore baseline, synchronize every installed variant and run `npx tsx scripts/dev/check-docker-build-variants.ts`. Source removal does not authorize deleting retained database tables or weakening authentication.
