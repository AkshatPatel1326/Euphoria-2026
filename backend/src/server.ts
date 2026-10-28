import "dotenv/config";
import app from "./app";
import { SponsorService } from "./modules/catalog/sponsor.service";
import { SponsoredPassQueueService } from "./modules/passes/sponsored-pass-queue.service";

// Euphoria Backend Server instance

const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 5000;

const server = app.listen(PORT, async () => {
  console.log(`🚀 Euphoria Backend Server running on http://localhost:${PORT}`);
  console.log(`📡 Health check available at: http://localhost:${PORT}/api/health`);

  // Ensure default 2026 partner sponsors are populated in database
  await SponsorService.syncInitial2026Sponsors();

  // Safely resume any interrupted bulk pass jobs after server restart
  await SponsoredPassQueueService.resumeInterruptedJobs().catch(console.error);
});

// Graceful shutdown handling
const gracefulShutdown = (signal: string) => {
  console.log(`\n${signal} received. Closing HTTP server gracefully...`);
  server.close(() => {
    console.log("HTTP server closed. Process terminating.");
    process.exit(0);
  });

  // Force close after 10s if connections linger
  setTimeout(() => {
    console.error("Forcefully shutting down server due to timeout.");
    process.exit(1);
  }, 10000);
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

export default server;
