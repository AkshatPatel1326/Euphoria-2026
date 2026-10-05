import { prisma } from "../../lib/prisma";
import type { Sponsor } from "../../../generated/prisma/client";
import { HttpError } from "../../lib/errors";

export interface CreateSponsorInput {
  name: string;
  logoUrl: string;
  tier?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export interface UpdateSponsorInput {
  name?: string;
  logoUrl?: string;
  tier?: string | null;
  category?: string | null;
  websiteUrl?: string | null;
  displayOrder?: number;
  isActive?: boolean;
}

export const INITIAL_2026_SPONSORS: Array<{
  id: string;
  name: string;
  logoUrl: string;
  displayOrder: number;
  isActive: boolean;
}> = [
  {
    id: "sponsor-2026-programmers-point",
    name: "Programmers Point",
    logoUrl: "/assets/Current Sponsor Programers Point.png",
    displayOrder: 1,
    isActive: true,
  },
  {
    id: "sponsor-2026-samatrix",
    name: "Samatrix.io",
    logoUrl: "/assets/Current Sponsor Samatrix.png",
    displayOrder: 2,
    isActive: true,
  },
  {
    id: "sponsor-2026-sitabienceip",
    name: "SitaBienceIP",
    logoUrl: "/assets/Current Sponsor Sitabienceip.png",
    displayOrder: 3,
    isActive: true,
  },
  {
    id: "sponsor-2026-universal-informatics",
    name: "Universal Informatics",
    logoUrl: "/assets/Current Sponsor Universal Informatics.png",
    displayOrder: 4,
    isActive: true,
  },
];

export class SponsorService {
  /**
   * Automatically synchronizes the 4 foundational 2026 partner sponsors
   * so they are active and present in the database by default.
   */
  public static async syncInitial2026Sponsors(): Promise<void> {
    try {
      // Clean up any historical/legacy test rows so database contains ONLY Current Sponsors
      await prisma.sponsor.deleteMany({
        where: {
          OR: [
            { id: { startsWith: "sponsor-past-" } },
            { id: { startsWith: "sponsor-featured-" } },
          ],
        },
      });

      for (const item of INITIAL_2026_SPONSORS) {
        const existing = await prisma.sponsor.findFirst({
          where: {
            OR: [
              { id: item.id },
              { name: { equals: item.name, mode: "insensitive" } },
              { logoUrl: item.logoUrl },
            ],
          },
        });

        if (!existing) {
          await prisma.sponsor.create({
            data: {
              id: item.id,
              name: item.name,
              logoUrl: item.logoUrl,
              displayOrder: item.displayOrder,
              order: item.displayOrder,
              isActive: item.isActive,
            },
          });
        }
      }
    } catch (err: any) {
      console.error("[SponsorService] Error syncing initial sponsors:", err?.message);
    }
  }

  /**
   * Retrieves all active festival sponsors sorted strictly by displayOrder ascending.
   * Public endpoint.
   */
  public static async getActiveSponsors(): Promise<Sponsor[]> {
    return await prisma.sponsor.findMany({
      where: {
        isActive: true,
      },
      orderBy: [
        { displayOrder: "asc" },
        { order: "asc" },
        { createdAt: "asc" },
      ],
    });
  }

  /**
   * Retrieves all festival sponsors (active and inactive) for Admin Management.
   * Admin-only.
   */
  public static async getAllSponsorsAdmin(): Promise<Sponsor[]> {
    return await prisma.sponsor.findMany({
      orderBy: [
        { displayOrder: "asc" },
        { order: "asc" },
        { createdAt: "asc" },
      ],
    });
  }

  /**
   * Creates a new sponsor in the database.
   * Admin-only.
   */
  public static async createSponsor(input: CreateSponsorInput): Promise<Sponsor> {
    const name = (input.name || "").trim();
    const logoUrl = (input.logoUrl || "").trim();

    if (!name) {
      throw new HttpError("Sponsor name is required", 400);
    }
    if (!logoUrl) {
      throw new HttpError("Sponsor logo is required", 400);
    }

    const displayOrder =
      typeof input.displayOrder === "number" && !isNaN(input.displayOrder)
        ? input.displayOrder
        : 0;

    return await prisma.sponsor.create({
      data: {
        name,
        logoUrl,
        tier: input.tier ? input.tier.trim() : null,
        category: input.category ? input.category.trim() : null,
        websiteUrl: input.websiteUrl ? input.websiteUrl.trim() : null,
        displayOrder,
        order: displayOrder,
        isActive: input.isActive !== undefined ? input.isActive : true,
      },
    });
  }

  /**
   * Updates an existing sponsor.
   * Admin-only.
   */
  public static async updateSponsor(id: string, input: UpdateSponsorInput): Promise<Sponsor> {
    const cleanId = (id || "").trim();
    if (!cleanId) {
      throw new HttpError("Sponsor ID is required", 400);
    }

    const existing = await prisma.sponsor.findUnique({
      where: { id: cleanId },
    });

    if (!existing) {
      throw new HttpError("Sponsor not found", 404);
    }

    const updateData: Record<string, any> = {};

    if (input.name !== undefined) {
      const name = input.name.trim();
      if (!name) throw new HttpError("Sponsor name cannot be empty", 400);
      updateData.name = name;
    }

    if (input.logoUrl !== undefined) {
      const logoUrl = input.logoUrl.trim();
      if (!logoUrl) throw new HttpError("Sponsor logo cannot be empty", 400);
      updateData.logoUrl = logoUrl;
    }

    if (input.tier !== undefined) {
      updateData.tier = input.tier ? input.tier.trim() : null;
    }

    if (input.category !== undefined) {
      updateData.category = input.category ? input.category.trim() : null;
    }

    if (input.websiteUrl !== undefined) {
      updateData.websiteUrl = input.websiteUrl ? input.websiteUrl.trim() : null;
    }

    if (input.displayOrder !== undefined) {
      const orderVal = Number(input.displayOrder) || 0;
      updateData.displayOrder = orderVal;
      updateData.order = orderVal;
    }

    if (input.isActive !== undefined) {
      updateData.isActive = Boolean(input.isActive);
    }

    return await prisma.sponsor.update({
      where: { id: cleanId },
      data: updateData,
    });
  }

  /**
   * Toggles the active status of a sponsor.
   * Admin-only.
   */
  public static async toggleSponsorActive(id: string): Promise<Sponsor> {
    const cleanId = (id || "").trim();
    if (!cleanId) {
      throw new HttpError("Sponsor ID is required", 400);
    }

    const existing = await prisma.sponsor.findUnique({
      where: { id: cleanId },
    });

    if (!existing) {
      throw new HttpError("Sponsor not found", 404);
    }

    return await prisma.sponsor.update({
      where: { id: cleanId },
      data: {
        isActive: !existing.isActive,
      },
    });
  }

  /**
   * Deletes a sponsor from the database.
   * Admin-only.
   */
  public static async deleteSponsor(id: string): Promise<{ success: boolean; id: string }> {
    const cleanId = (id || "").trim();
    if (!cleanId) {
      throw new HttpError("Sponsor ID is required", 400);
    }

    const existing = await prisma.sponsor.findUnique({
      where: { id: cleanId },
    });

    if (!existing) {
      throw new HttpError("Sponsor not found", 404);
    }

    await prisma.sponsor.delete({
      where: { id: cleanId },
    });

    return { success: true, id: cleanId };
  }
}
