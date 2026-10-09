import { validateImageFormat } from "../lib/storage";
import { HttpError } from "../lib/errors";

async function runTests() {
  console.log("==================================================");
  console.log("RUNNING POSTER UPLOAD & STORAGE VALIDATION SUITE");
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

  // 1. Test Valid JPEG binary
  try {
    const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00]);
    const res = validateImageFormat(validJpeg, "image/jpeg", "poster.jpg");
    assert(res.ext === "jpg" && res.mimeType === "image/jpeg", "Valid JPEG binary detection");
  } catch (err: any) {
    assert(false, `Valid JPEG binary detection failed: ${err.message}`);
  }

  // 2. Test Valid PNG binary
  try {
    const validPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
    const res = validateImageFormat(validPng, "image/png", "poster.png");
    assert(res.ext === "png" && res.mimeType === "image/png", "Valid PNG binary detection");
  } catch (err: any) {
    assert(false, `Valid PNG binary detection failed: ${err.message}`);
  }

  // 3. Test Valid WebP binary
  try {
    const validWebp = Buffer.from([
      0x52, 0x49, 0x46, 0x46, // "RIFF"
      0x24, 0x00, 0x00, 0x00,
      0x57, 0x45, 0x42, 0x50, // "WEBP"
      0x56, 0x50, 0x38, 0x20
    ]);
    const res = validateImageFormat(validWebp, "image/webp", "poster.webp");
    assert(res.ext === "webp" && res.mimeType === "image/webp", "Valid WebP binary detection");
  } catch (err: any) {
    assert(false, `Valid WebP binary detection failed: ${err.message}`);
  }

  // 4. Test Valid SVG text
  try {
    const validSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40"/></svg>');
    const res = validateImageFormat(validSvg, "image/svg+xml", "poster.svg");
    assert(res.ext === "svg" && res.mimeType === "image/svg+xml", "Valid SVG XML detection");
  } catch (err: any) {
    assert(false, `Valid SVG XML detection failed: ${err.message}`);
  }

  // 5. Test Invalid File Rejection (Arbitrary executable / text file posing as jpg)
  try {
    const fakeJpeg = Buffer.from("MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00This is an executable");
    validateImageFormat(fakeJpeg, "image/jpeg", "malicious.jpg");
    assert(false, "Fake JPEG (executable binary) should have been rejected");
  } catch (err: any) {
    assert(err instanceof HttpError && err.statusCode === 400, "Fake JPEG correctly rejected with 400");
  }

  // 6. Test Oversized file rejection (>5MB)
  try {
    const oversizedBuffer = Buffer.alloc(5 * 1024 * 1024 + 1024, 0xff);
    oversizedBuffer[0] = 0xff;
    oversizedBuffer[1] = 0xd8;
    oversizedBuffer[2] = 0xff;
    validateImageFormat(oversizedBuffer, "image/jpeg", "huge.jpg");
    assert(false, "Oversized buffer (>5MB) should have been rejected");
  } catch (err: any) {
    assert(err instanceof HttpError && err.statusCode === 400 && err.message.includes("5MB"), "Oversized buffer correctly rejected with 5MB limit message");
  }

  // 7. Test Empty file rejection
  try {
    const emptyBuffer = Buffer.alloc(0);
    validateImageFormat(emptyBuffer);
    assert(false, "Empty buffer should have been rejected");
  } catch (err: any) {
    assert(err instanceof HttpError && err.statusCode === 400, "Empty buffer correctly rejected with 400");
  }

  console.log("==================================================");
  console.log(`TEST SUMMARY: ${passed} passed, ${failed} failed`);
  console.log("==================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch((e) => {
  console.error("Test execution failed:", e);
  process.exit(1);
});
