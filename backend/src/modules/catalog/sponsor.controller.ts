import type { Request, Response, NextFunction } from "express";
import { SponsorService } from "./sponsor.service";

/**
 * GET /api/sponsors
 * Public: Retrieves active festival sponsors ordered by displayOrder
 */
export const getActiveSponsorsHandler = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sponsors = await SponsorService.getActiveSponsors();

    res.status(200).json({
      status: "success",
      count: sponsors.length,
      data: { sponsors },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/admin/sponsors
 * Admin: Retrieves all sponsors (both active & inactive)
 */
export const getAllSponsorsAdminHandler = async (
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sponsors = await SponsorService.getAllSponsorsAdmin();

    res.status(200).json({
      status: "success",
      count: sponsors.length,
      data: { sponsors },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * POST /api/admin/sponsors
 * Admin: Creates a new sponsor
 */
export const createSponsorAdminHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const sponsor = await SponsorService.createSponsor(req.body);

    res.status(201).json({
      status: "success",
      message: "Sponsor created successfully",
      data: { sponsor },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PUT /api/admin/sponsors/:id
 * Admin: Updates an existing sponsor
 */
export const updateSponsorAdminHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = req.params.id as string;
    const sponsor = await SponsorService.updateSponsor(id, req.body);

    res.status(200).json({
      status: "success",
      message: "Sponsor updated successfully",
      data: { sponsor },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * PATCH /api/admin/sponsors/:id/toggle-active
 * Admin: Toggles active status of a sponsor
 */
export const toggleSponsorActiveAdminHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = req.params.id as string;
    const sponsor = await SponsorService.toggleSponsorActive(id);

    res.status(200).json({
      status: "success",
      message: `Sponsor is now ${sponsor.isActive ? "active" : "inactive"}`,
      data: { sponsor },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * DELETE /api/admin/sponsors/:id
 * Admin: Deletes a sponsor
 */
export const deleteSponsorAdminHandler = async (
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const id = req.params.id as string;
    const result = await SponsorService.deleteSponsor(id);

    res.status(200).json({
      status: "success",
      message: "Sponsor deleted successfully",
      data: result,
    });
  } catch (error) {
    next(error);
  }
};
