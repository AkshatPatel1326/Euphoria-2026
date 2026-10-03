import "dotenv/config";
import { prisma } from "../lib/prisma";
import { PassQrService } from "../modules/passes/pass-qr.service";
import fs from "fs";
import path from "path";

async function main() {
  const holder = await prisma.passHolder.findFirst({
    where: { isActive: true, ticketNumber: { not: null }, qrToken: { not: null } },
    include: { passPurchase: { include: { pass: true } } },
  });

  if (!holder) {
    console.error("No confirmed pass holder found for preview.");
    return;
  }

  const { qrDataUrl } = await PassQrService.getPassHolderQr(holder.id);
  const passName = holder.passPurchase.pass?.name || "All Access Festival Pass";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>SAGE EUPHORIA 2026 — Synchronized Mobile Festival Pass Preview</title>
  <style>
    * {
      box-sizing: border-box;
    }
    body {
      margin: 0;
      padding: 30px 16px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background: #06030a;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      color: #ffffff;
    }
    .header-bar {
      text-align: center;
      margin-bottom: 20px;
    }
    .status-badge {
      display: inline-block;
      padding: 4px 14px;
      background: rgba(245, 158, 11, 0.15);
      border: 1px solid rgba(245, 158, 11, 0.4);
      color: #F59E0B;
      border-radius: 9999px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    .pass-card {
      width: 100%;
      max-width: 360px;
      background: #0c0612;
      background: linear-gradient(180deg, #140b1e 0%, #0c0612 100%);
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 20px;
      padding: 22px 18px;
      box-shadow: 0 20px 50px rgba(0, 0, 0, 0.7);
      text-align: center;
      position: relative;
    }
    .festival-name {
      font-size: 23px;
      font-weight: 900;
      letter-spacing: 0.14em;
      color: #ffffff;
      text-transform: uppercase;
      margin: 0 0 2px 0;
    }
    .hero-line {
      font-size: 9px;
      font-weight: 600;
      letter-spacing: 0.22em;
      color: #CBD5E1;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .divider-line {
      width: 36px;
      height: 1.5px;
      background: rgba(245, 158, 11, 0.5);
      margin: 0 auto 8px auto;
      border-radius: 9999px;
    }
    .badge-title {
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.18em;
      color: #F59E0B;
      text-transform: uppercase;
      margin-bottom: 12px;
    }
    .holder-section {
      margin-bottom: 12px;
    }
    .holder-label {
      font-size: 9px;
      letter-spacing: 0.15em;
      font-weight: 600;
      color: #94A3B8;
      text-transform: uppercase;
      margin-bottom: 2px;
    }
    .holder-name {
      font-size: 20px;
      font-weight: 800;
      color: #ffffff;
      letter-spacing: -0.01em;
      text-transform: capitalize;
      margin-bottom: 2px;
    }
    .pass-type-badge {
      display: inline-block;
      font-size: 11.5px;
      font-weight: 600;
      color: #D8B4FE;
    }
    .qr-frame {
      display: inline-block;
      background-color: #ffffff;
      padding: 10px;
      border-radius: 14px;
      border: 1px solid rgba(255, 255, 255, 0.2);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      margin-top: 6px;
    }
    .qr-image {
      display: block;
      width: 220px;
      height: 220px;
      image-rendering: pixelated;
      margin: 0 auto;
    }
    .instruction-badge {
      display: inline-block;
      margin-top: 10px;
      padding: 4px 14px;
      border-radius: 9999px;
      background: rgba(16, 185, 129, 0.15);
      border: 1px solid #10B981;
      font-size: 11px;
      font-weight: 700;
      color: #34D399;
      letter-spacing: 0.03em;
    }
    .ticket-box {
      background: #181126;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 12px;
      padding: 8px 14px;
      margin: 12px 0;
      text-align: left;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .ticket-label {
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.12em;
      color: #94A3B8;
      text-transform: uppercase;
    }
    .ticket-value {
      font-family: monospace;
      font-size: 13px;
      font-weight: 800;
      color: #F8FAFC;
      letter-spacing: 0.08em;
      margin-top: 2px;
    }
    .validity-section {
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      padding-top: 10px;
      margin-bottom: 12px;
    }
    .validity-title {
      font-size: 8.5px;
      font-weight: 600;
      letter-spacing: 0.15em;
      color: #94A3B8;
      text-transform: uppercase;
      margin-bottom: 6px;
    }
    .validity-grid {
      display: flex;
      gap: 6px;
      justify-content: center;
    }
    .day-card {
      flex: 1;
      border-radius: 8px;
      padding: 6px 4px;
      text-align: center;
    }
    .day-disabled {
      background: rgba(18, 13, 28, 0.6);
      border: 1px solid rgba(255, 255, 255, 0.06);
      color: #64748B;
    }
    .day-disabled .date-str {
      text-decoration: line-through;
    }
    .day-active {
      background: #181126;
      border: 1px solid rgba(16, 185, 129, 0.4);
      color: #ffffff;
    }
    .day-title {
      font-size: 9.5px;
      font-weight: 700;
    }
    .date-str {
      font-size: 8.5px;
      font-family: monospace;
      margin: 1px 0;
    }
    .day-active .date-str {
      color: #CBD5E1;
      font-weight: 700;
    }
    .status-tag {
      font-size: 7.5px;
      font-weight: 700;
      text-transform: uppercase;
    }
    .day-active .status-tag {
      color: #34D399;
    }
    .university-footer {
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      padding-top: 8px;
      font-size: 9.5px;
      font-weight: 700;
      letter-spacing: 0.18em;
      color: #94A3B8;
      text-transform: uppercase;
    }
    .preview-info {
      margin-top: 16px;
      font-size: 11.5px;
      color: rgba(255, 255, 255, 0.6);
      text-align: center;
      max-width: 360px;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="header-bar">
    <div class="status-badge">SAGE EUPHORIA 2026</div>
    <div style="font-size: 14px; font-weight: 600; color: rgba(255, 255, 255, 0.9);">
      Synchronized Mobile Festival Pass Preview
    </div>
  </div>

  <div class="pass-card">
    <div class="festival-name">EUPHORIA 2026</div>
    <div class="hero-line">THE CELEBRATION BEYOND BOUNDARIES</div>

    <div class="divider-line"></div>

    <div class="badge-title">FESTIVAL PASS</div>

    <div class="holder-section">
      <div class="holder-label">PASS HOLDER</div>
      <div class="holder-name">${holder.fullName}</div>
      <div class="pass-type-badge">${passName}</div>
    </div>

    <div>
      <div class="qr-frame">
        <img class="qr-image" src="${qrDataUrl}" alt="Festival Pass QR" />
      </div>
      <div>
        <span class="instruction-badge">Show this QR at entry</span>
      </div>
    </div>

    <div class="ticket-box">
      <div>
        <div class="ticket-label">TICKET NUMBER</div>
        <div class="ticket-value">${holder.ticketNumber}</div>
      </div>
    </div>

    <div class="validity-section">
      <div class="validity-title">FESTIVAL PASS VALIDITY</div>
      <div class="validity-grid">
        <div class="day-card day-disabled">
          <div class="day-title">Day 1</div>
          <div class="date-str">28 OCT</div>
          <div class="status-tag">Disabled</div>
        </div>
        <div class="day-card day-active">
          <div class="day-title">Day 2</div>
          <div class="date-str">29 OCT</div>
          <div class="status-tag">Active</div>
        </div>
        <div class="day-card day-active">
          <div class="day-title">Day 3</div>
          <div class="date-str">30 OCT</div>
          <div class="status-tag">Active</div>
        </div>
      </div>
    </div>

    <div class="university-footer">
      SAGE UNIVERSITY INDORE
    </div>
  </div>

  <div class="preview-info">
    Visual theme synchronized with the Euphoria 2026 transactional email system: deep near-black background, charcoal-purple card, gold/amber badge accents, emerald green confirmation, and crisp scannable QR.
  </div>
</body>
</html>`;

  const outputPathRoot = path.resolve(process.cwd(), "..", "preview-festival-pass.html");
  const outputPathBackend = path.resolve(process.cwd(), "preview-festival-pass.html");
  fs.writeFileSync(outputPathBackend, html, "utf8");
  fs.writeFileSync(outputPathRoot, html, "utf8");
  console.log("✓ Successfully generated synchronized preview-festival-pass.html at:");
  console.log(" ", outputPathBackend);
  console.log(" ", outputPathRoot);
}

main()
  .catch((err) => {
    console.error("Error generating preview:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
