const jobService = require("../../services/procurement/maintenanceFacilityJob.service");
const { successResponse, errorResponse } = require("../../utils/response");

const respondError = (res, error) => errorResponse(res, error.message, error.statusCode || 500);
const isDoubleBody = (req) => req.body?.is_double_database !== false;

// Master of maintenance and facility jobs (Maintenance Job / Facility Job).
module.exports = {
  async getAll(req, res) {
    try {
      const query = req.query || {};
      return successResponse(res, await jobService.list({
        jobType: query.job_type,
        search: query.search,
        includeInactive: String(query.include_inactive) === "true",
      }));
    } catch (error) { return respondError(res, error); }
  },
  async getById(req, res) {
    try {
      return successResponse(res, await jobService.getById(req.params.id));
    } catch (error) { return respondError(res, error); }
  },
  async create(req, res) {
    try {
      return successResponse(res, await jobService.create(req.body || {}, isDoubleBody(req)),
        "Maintenance & facility job created", 201);
    } catch (error) { return respondError(res, error); }
  },
  async update(req, res) {
    try {
      return successResponse(res, await jobService.update(req.params.id, req.body || {}, isDoubleBody(req)),
        "Maintenance & facility job updated");
    } catch (error) { return respondError(res, error); }
  },
  async remove(req, res) {
    try {
      return successResponse(res, await jobService.deactivate(req.params.id, req.query?.is_double_database !== "false"),
        "Maintenance & facility job deactivated");
    } catch (error) { return respondError(res, error); }
  },
};
