const meetingRoomService = require("../services/meetingRoom.service");
const { successResponse, errorResponse } = require("../utils/response");

const respondError = (res, error) => errorResponse(res, error.message, error.statusCode || 500);
const isDoubleBody = (req) => req.body?.is_double_database !== false;

// Master of meeting rooms, chosen for an offline interview.
module.exports = {
  async getAll(req, res) {
    try {
      const query = req.query || {};
      return successResponse(res, await meetingRoomService.list({
        includeInactive: String(query.include_inactive) === "true",
        search: query.search,
      }));
    } catch (error) { return respondError(res, error); }
  },
  async getById(req, res) {
    try {
      return successResponse(res, await meetingRoomService.getById(req.params.id));
    } catch (error) { return respondError(res, error); }
  },
  async create(req, res) {
    try {
      return successResponse(res, await meetingRoomService.create(req.body || {}, isDoubleBody(req)), "Meeting room created", 201);
    } catch (error) { return respondError(res, error); }
  },
  async update(req, res) {
    try {
      return successResponse(res, await meetingRoomService.update(req.params.id, req.body || {}, isDoubleBody(req)),
        "Meeting room updated");
    } catch (error) { return respondError(res, error); }
  },
  async remove(req, res) {
    try {
      return successResponse(res,
        await meetingRoomService.deactivate(req.params.id, req.query?.is_double_database !== "false"),
        "Meeting room deactivated");
    } catch (error) { return respondError(res, error); }
  },
};
