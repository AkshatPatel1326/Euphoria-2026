import { EventService } from "../modules/events/event.service";
import { prisma } from "../lib/prisma";
import { Role } from "../../generated/prisma/client";

async function runServiceTests() {
  console.log("==================================================");
  console.log("TESTING EVENT POSTER SERVICE LOGIC & ISOLATION");
  console.log("==================================================");

  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string) {
    if (condition) {
      console.log(`✓ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`✗ FAIL: ${testName}`);
      failed++;
    }
  }

  // Find an existing event for non-destructive read & validation testing
  const event = await prisma.event.findFirst({
    where: { status: "PUBLISHED" },
  });

  if (!event) {
    console.log("ℹ No published event found in database. Skipping DB-dependent check.");
    return;
  }

  const initialPosterUrl = event.posterUrl;

  // 1. Test unauthorized user rejection
  try {
    const fakeParticipant = { id: "non-organizer-id", email: "p@example.com", role: Role.PARTICIPANT };
    await EventService.uploadPoster(
      event.id,
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
      "test.jpg",
      fakeParticipant
    );
    assert(false, "Participant user should be rejected with 403");
  } catch (err: any) {
    assert(err.statusCode === 403, "Unauthorized role rejected with 403 Forbidden");
  }

  // 2. Test nonexistent event rejection
  try {
    const adminUser = { id: "admin-id", email: "admin@sageuniversity.in", role: Role.ADMIN };
    await EventService.uploadPoster(
      "non-existent-event-id-9999",
      "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
      "test.jpg",
      adminUser
    );
    assert(false, "Nonexistent event should be rejected with 404");
  } catch (err: any) {
    assert(err.statusCode === 404, "Nonexistent event rejected with 404 Not Found");
  }

  // 3. Test corrupted Base64 image payload rejection
  try {
    const adminUser = { id: "admin-id", email: "admin@sageuniversity.in", role: Role.ADMIN };
    await EventService.uploadPoster(
      event.id,
      "data:image/jpeg;base64,NOT_A_REAL_IMAGE_DATA_CORRUPT_BYTES",
      "test.jpg",
      adminUser
    );
    assert(false, "Corrupt base64 image data should be rejected with 400");
  } catch (err: any) {
    assert(err.statusCode === 400, "Corrupt image payload rejected with 400 Bad Request");
  }

  // 4. Verify existing event record and posterUrl remained untouched
  const reloadedEvent = await prisma.event.findUnique({ where: { id: event.id } });
  assert(
    reloadedEvent?.posterUrl === initialPosterUrl,
    "Existing event posterUrl remained completely intact after failed upload attempts"
  );

  console.log("==================================================");
  console.log(`SERVICE TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runServiceTests()
  .catch((e) => {
    console.error("Test error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
