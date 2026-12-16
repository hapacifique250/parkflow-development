import { purgeOrphanPhotos } from "../src/shared/services/photo-retention.service.js";

purgeOrphanPhotos()
  .then(({ removed, examined }) => {
    console.log(`Orphan photo purge complete: removed=${removed}, examined=${examined}.`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Orphan photo purge failed.");
    process.exitCode = 1;
  });
