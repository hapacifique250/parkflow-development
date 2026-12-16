import { purgeExpiredPhotos } from "../src/shared/services/photo-retention.service.js";

purgeExpiredPhotos()
  .then((deleted) => {
    console.log(`Expired photo purge complete: deleted=${deleted}.`);
  })
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Expired photo purge failed.");
    process.exitCode = 1;
  });
